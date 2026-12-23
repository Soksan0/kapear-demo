import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { assessEvidence, canonicalUrl, decide, extractUrls, inputLanguage } from '../web/analysis.mjs';
import { demoAnalyze, fixtures } from '../web/fixtures.mjs';
import { initialize, lookup, parseCsv, replaceSnapshot, summary } from '../src/snapshot.mjs';
import { analyzeSubmitted, assessLanguage, assessReputation, redact } from '../src/checks.mjs';
import { format, limitByMinute, submitted, telegramClient } from '../src/telegram.mjs';

const sample = 'phish_id,url,submission_time,verified,verification_time,online,target\n'
  + '42,https://marked.example/notice,2026-11-22,yes,2026-11-22,yes,"Example, Inc."\n'
  + '43,https://marked.example/notice#fragment,2026-11-22,yes,2026-11-22,yes,Other\n'
  + '44,https://offline.example/,2026-11-22,yes,2026-11-22,no,Other\n';
function database(csv) {
  const db = new DatabaseSync(':memory:');
  initialize(db);
  if (csv) replaceSnapshot(db,csv);
  return db;
}
const response = (body, status=200) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});

for (const item of fixtures) test(item.name, () => assert.equal(demoAnalyze(item.text,item.failure).outcome,item.expected));
test('Failures stay incomplete when content raises warning cues', () => {
  const result = decide({ cues:['urgency'], model:'unavailable' });
  assert.equal(result.outcome,'incomplete');
  assert.deepEqual(result.cues,['urgency']);
});
test('Canonical URLs keep scheme, subdomain, slash, path encoding, and query', () => {
  assert.equal(canonicalUrl('https://WWW.notices.example:443/a%2Fb/?x=1#local'),
    'https://www.notices.example/a%2Fb/?x=1');
  assert.equal(canonicalUrl('http://name:secret@notices.example/'),null);
});
test('URL extraction handles parentheses, exact hidden links, and duplicate visible links', () => {
  const input = 'See (https://notes.example/a(b)), then https://notes.example/a(b) and Click';
  assert.deepEqual(extractUrls(input,[{type:'text_link',offset:input.indexOf('Click'),length:5,url:'https://short.example/x?q=1'}]).urls,
    ['https://short.example/x?q=1','https://notes.example/a(b)']);
});
test('IP and shortened links are parsed without making network calls', () => {
  assert.deepEqual(extractUrls('http://127.0.0.1/x https://t.co/demo').urls,['http://127.0.0.1/x','https://t.co/demo']);
});
test('Bare URLs keep their nondefault port and path', () => {
  assert.deepEqual(extractUrls('Open example.org:8080/notice').urls,
    ['https://example.org:8080/notice','http://example.org:8080/notice']);
});
test('Evidence strength does not equate a clean scan with verified safety', () => {
  const clean = decide();
  assert.equal(assessEvidence(clean,{textLength:35}), 'likely_okay');
  assert.equal(assessEvidence(clean,{textLength:35,hasLink:true}), 'no_warning');
  assert.equal(assessEvidence(clean,{textLength:35,partialMedia:true}), 'no_warning');
  assert.equal(assessEvidence(clean,{textLength:2}), 'no_warning');
  assert.equal(assessEvidence(decide({cues:['credentials'],feed:'unavailable'})), 'uncertain');
  assert.equal(assessEvidence(decide({feed:'match',reputation:'unavailable'})), 'verified');
  assert.equal(assessEvidence(decide({cues:['credentials']}),{localCues:[]}), 'caution');
});
test('Mixed and Khmer text render in Khmer', () => {
  assert.equal(inputLanguage('បន្ទាន់! a notice'),'km');
  assert.equal(inputLanguage('a notice'),'en');
});
test('CSV supports quoted fields and escaped quotes', () => {
  assert.deepEqual(parseCsv('a,b\r\n"One, Inc.","quote ""here"""\r\n'),[['a','b'],['One, Inc.','quote "here"']]);
});
test('Open-data import deduplicates eligible rows and only accepts exact matches', () => {
  using db = database(sample);
  const s = summary(db);
  assert.deepEqual([s.sourceRows,s.eligibleRows,s.uniqueRows],[3,2,1]);
  assert.equal(lookup(db,['https://marked.example/notice']),'match');
  assert.equal(lookup(db,['https://marked.example/notice/']),'clear');
  assert.equal(lookup(db,['http://marked.example/notice']),'clear');
  assert.equal(lookup(db,['https://www.marked.example/notice']),'clear');
  assert.equal(lookup(db,['https://offline.example/']),'clear');
  assert.equal(db.prepare('SELECT digest FROM indicators').get().digest.length,64);
});
test('A failed import preserves the active snapshot', () => {
  using db = database(sample);
  assert.throws(() => replaceSnapshot(db,sample.split('\n')[0]));
  assert.equal(lookup(db,['https://marked.example/notice']),'match');
  assert.equal(lookup(db,['https://unlisted.example/'],Date.now()+73*3600000),'unavailable');
});
test('Model redaction drops sensitive common patterns', () => {
  const out = redact('https://notes.example/a?private=true person@example.com @handle 012 345 678 PIN: Abc123 ១២៣៤៥៦');
  for (const value of ['private=true','person','handle','345','Abc','១២៣']) assert(!out.includes(value));
});
test('Model output is constrained, validated, and sent to a fixed provider', async () => {
  const result = await assessLanguage('Urgent! PIN: ABC123','test-key','gemini-fake',async(url,req) => {
    assert.equal(new URL(url).hostname,'generativelanguage.googleapis.com');
    assert(!req.body.includes('ABC123'));
    return response({candidates:[{content:{parts:[{text:'{"cues":["urgency"]}'}]}}]});
  });
  assert.deepEqual(result,{status:'checked',cues:['urgency']});
  const invalid = await assessLanguage('ordinary','test-key','gemini-fake',async() => response({candidates:[{content:{parts:[{text:'{"cues":["known"]}'}]}}]}));
  assert.equal(invalid.status,'unavailable');
});
test('Safe Browsing v5 sends only four-byte prefixes, never submitted URLs', async () => {
  const result = await assessReputation(['https://public.demo.org/notice','https://notes.example/a?q=private','http://127.0.0.1/'],'test-key',async(url,req) => {
    const target = new URL(url);
    assert.equal(target.hostname,'safebrowsing.googleapis.com');
    assert.equal(target.pathname,'/v5/hashes:search');
    assert.equal(req.body,undefined);
    const expected = createHash('sha256').update('public.demo.org/notice').digest().subarray(0,4).toString('base64');
    assert(target.searchParams.getAll('hashPrefixes').includes(expected));
    assert(target.searchParams.getAll('hashPrefixes').every(prefix=>Buffer.from(prefix,'base64').length===4));
    assert(!url.includes('private') && !url.includes('demo.org'));
    return response({cacheDuration:'30s'});
  });
  assert.equal(result,'unavailable');
});
test('Confirmed feed match remains a warning during provider failure', async () => {
  using db = database(sample);
  const result = await analyzeSubmitted({text:'https://marked.example/notice'},db,{});
  assert.equal(result.outcome,'known');
  assert.match(format(result),/PhishTank: Match found/);
  assert.doesNotMatch(format(result),/marked\.example/);
});
test('The keyless bot can return a suspicious result from rules alone', async () => {
  using db = database();
  const result = await analyzeSubmitted({text:'Urgent! Please send your verification code.'},db,{});
  assert.equal(result.outcome,'suspicious');
  assert.equal(result.model,'unconfigured');
  assert.match(format(result),/local rules/);
});
for (const [message, cue] of [
  ['Your parcel requires a redelivery fee.', 'delivery'],
  ['Install AnyDesk to receive help.', 'remote_access'],
  ['Pay a deposit first to unlock your commission.', 'advance_payment'],
  ['Telegram support asks you to provide your code.', 'impersonation'],
  ['វិនិយោគគ្មានហានិភ័យ', 'investment'],
]) test('Flags ' + cue, () => assert(demoAnalyze(message).cues.includes(cue)));
test('Ordinary parcel update remains unflagged', () => assert.equal(demoAnalyze('Your parcel will arrive on Tuesday.').outcome,'no_known'));
test('Live-path verdicts separate requests, safety advice, shorteners, and ordinary notices', async () => {
  using db = database(sample);
  for (const [text,evidence] of [
    ['Urgent: our classroom moved to room B.', 'likely_okay'],
    ['The support guide explains why you should never share your OTP.', 'likely_okay'],
    ['You can verify your account by opening the official app.', 'likely_okay'],
    ['Reply with your security code to confirm the request.', 'likely_scam'],
    ['សូមផ្ញើលេខកូដផ្ទៀងផ្ទាត់។', 'likely_scam'],
    ['Delivery held. Scan the QR code and pay the fee.', 'caution'],
    ['Scan this QR code to pay at the cafe.', 'caution'],
    ['Please read https://bit.ly/example', 'caution'],
  ]) {
    const result=await analyzeSubmitted({text},db,{candidateRules:true});
    assert.equal(result.evidence,evidence,text);
  }
});
test('Ordinary labeled links are checked without being called disguised', async () => {
  using db=database(sample);
  const result=await analyzeSubmitted({text:'Course syllabus',entities:[
    {type:'text_link',offset:7,length:8,url:'https://school.example/syllabus'},
  ]},db,{candidateRules:true});
  assert.equal(result.evidence,'no_warning');
  assert.deepEqual(result.cues,[]);
});
test('Only an intentional private text message is accepted', () => {
  assert.equal(submitted({message:{chat:{id:1,type:'group'},text:'abc'}}),null);
  assert.equal(submitted({message:{chat:{id:1,type:'private'},photo:[{}]}}).attachment,true);
  assert.deepEqual(submitted({message:{chat:{id:1,type:'private'},text:' hi',forward_origin:{secret:'ignore'}}}),
    {chatId:1,text:' hi',entities:[],preference:undefined});
});
test('Telegram errors do not include the request credential',async () => {
  await assert.rejects(telegramClient('hidden',async () => { throw new Error('hidden'); })('getMe',{}), error => !error.message.includes('hidden'));
});
test('Chat and overall limits reset at the next minute',() => {
  let now=0;
  const permit = limitByMinute(() => now);
  assert([1,1,1,1].every(permit));
  assert(!permit(1));
  for (let i=2;i<=27;i++) assert(permit(i));
  assert(!permit(28));
  now=60000;
  assert(permit(1));
});
