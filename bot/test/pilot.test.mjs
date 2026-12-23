import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createReports,makeDraft,reportText,draftLifetime } from '../src/reports.mjs';
import { createConversation } from '../src/conversation.mjs';
import { inspectImage } from '../src/media.mjs';
import { submitted } from '../src/telegram.mjs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const fixture = 'Pay a refundable deposit. Reach me@example.org or +855 123 456 789.';
test('Example taps show the exact fictional input before the result in both languages',async()=>{
  const queue=createReports(new DatabaseSync(':memory:'));
  try {
    const reply=createConversation(queue,async item=>({text:item.text,outcome:'suspicious'}),()=> 'VERDICT');
    for (const preference of ['en','km']) {
      const result=await reply({chatId:1,action:'example',preference});
      assert(result.text.includes('“'+result.result.text+'”\n\nVERDICT'));
      assert(result.markup.inline_keyboard.flat().some(button=>button.callback_data==='report'));
    }
    assert.equal(queue.list().length,0);
  } finally {queue.close();}
});
test('Redacts links, identifiers and codes before preview and storage', () => {
  const text = reportText(fixture+' https://demo.example/q=t PIN: 999999');
  for (const value of ['me@example','855','123','demo.example','999999']) assert(!text.includes(value));
});
test('Invite, consent, duplicate, review, withdrawal and expiration', () => {
  const q = createReports(new DatabaseSync(':memory:'));
  try {
    const now=Date.now(), token=q.invite(now), draft=makeDraft(fixture,'en','text',now);
    assert.equal(q.save(4,draft,draft.nonce,now).status,'denied');
    assert(q.join(4,token,now));
    assert(!q.join(5,token,now));
    assert.equal(q.save(4,draft,'stale',now).status,'denied');
    assert.equal(q.save(4,draft,draft.nonce,now+draftLifetime).status,'denied');
    const saved=q.save(4,draft,draft.nonce,now);
    assert.equal(saved.status,'saved');
    assert.equal(q.save(4,draft,draft.nonce,now).status,'duplicate');
    const [record]=q.list();
    assert.equal(record.label,'pending');
    assert.equal(record.language,'en');
    assert(!('chatId' in record) && !('withdrawal' in record));
    assert.equal(q.review(record.id,'scam','task','group-1','development'),1);
    assert(q.withdraw(saved.withdrawal));
    assert.equal(q.list().length,0);
    q.save(4,draft,draft.nonce,now);
    q.expire(now+31*86400_000);
    assert.equal(q.list().length,0);
  } finally { q.close(); }
});
test('Report interaction previews, edits, rejects stale buttons and saves exactly once',async()=>{
  const q=createReports(new DatabaseSync(':memory:'));
  try {
    const reply=createConversation(q,async()=>({outcome:'suspicious'}),()=> 'Suspicious');
    const one=patch=>reply({chatId:1,...patch});
    assert.match((await one({text:'/start'})).text,/Forward/);
    assert.match((await one({action:'report'})).text,/invite-only/);
    await one({text:'/join '+q.invite()});
    await one({text:'/report'});
    const initial=await one({text:fixture});
    const [[firstSave,edit],[cancel]]=initial.markup.inline_keyboard;
    assert(!initial.text.includes('example.org'));
    assert.equal(q.list().length,0);
    await one({action:edit.callback_data});
    assert.match((await one({action:firstSave.callback_data})).text,/expired/);
    let revised=await one({text:'A suspicious deposit request.'});
    await one({action:revised.markup.inline_keyboard[1][0].callback_data});
    assert.equal(q.list().length,0);
    assert.match((await one({action:cancel.callback_data})).text,/expired/);
    await one({text:'/report'});
    revised=await one({text:'A suspicious deposit request.'});
    const saved=await one({action:revised.markup.inline_keyboard[0][0].callback_data});
    assert.match(saved.text,/\/withdraw /);
    assert.equal(q.list().length,1);
  } finally {q.close();}
});
test('Telegram callback must originate from its private chat owner',()=>{
  const callback_query={from:{id:5},message:{chat:{id:5,type:'private'}},data:'report',id:'callback'};
  assert.equal(submitted({callback_query}).action,'report');
  assert.equal(submitted({callback_query:{...callback_query,from:{id:6}}}),null);
});
test('Media temporary files are removed on an extraction error',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'kapear-test-'));
  try{
    assert.equal(await inspectImage(Buffer.from('bad'),{temp:directory,execute:async()=>{throw Error('bad input');}}),null);
    assert.deepEqual(await readdir(directory),[]);
  } finally {await rm(directory,{recursive:true,force:true});}
});
