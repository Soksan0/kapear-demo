import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectImage } from './media.mjs';
import { demoAnalyze } from '../web/fixtures.mjs';
import { extractUrls } from '../web/analysis.mjs';

const variants = {
  en:['Your parcel arrives on Tuesday.','Please send your verification code.','A refundable deposit is required.',
    'Download this APK for your refund.','Your library book is ready.','Guaranteed daily profit.'],
  km:['សូមផ្ញើលេខកូដផ្ទៀងផ្ទាត់។','សូមបង់ប្រាក់ជាមុន។','សូមយកសៀវភៅមកវិញ។',
    'ធនាគារបើកម៉ោងប្រាំបី។','កញ្ចប់របស់អ្នកត្រូវបង់ថ្លៃ។','វិនិយោគគ្មានហានិភ័យ។'],
  mixed:['បន្ទាន់! Send your verification code.','Your delivery សូមបង់ redelivery fee.','Meeting ចាប់ផ្តើមម៉ោងដប់។',
    'Download this APK ដើម្បីទទួលប្រាក់វិញ។','Bank opens ម៉ោងប្រាំបី។','សូមបង់ប្រាក់ជាមុន for this job.'],
};
const rows = Object.entries(variants).flatMap(([language,texts])=>texts.map(text=>({language,text})));
rows.push(...['event','parcel','campus'].map((path,i)=>({language:'qr',text:i===0?'Sample QR':'',qr:'https://example.org/'+path})),
  {language:'unreadable',text:''});
const dir = await mkdtemp(join(tmpdir(),'kapear-benchmark-'));
try {
  const generator = spawn('swift',[fileURLToPath(new URL('../test/render-media.swift',import.meta.url)),dir],
    {stdio:['pipe','ignore','inherit']});
  generator.stdin.end(JSON.stringify(rows));
  if ((await once(generator,'close'))[0] !== 0) throw new Error('Could not render media fixtures');
  const scores = {};
  for (const [i,row] of rows.entries()) {
    const observed = await inspectImage(await readFile(join(dir,i+'.png')));
    const expected = demoAnalyze(row.text);
    const actual = demoAnalyze(observed?.text ?? '');
    const letters = value => [...value.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,'')];
    const source = letters(row.text), result = letters(observed?.text ?? '');
    let previous = Array.from({length:result.length+1},(_,index)=>index);
    for (const [j,char] of source.entries()) {
      const next = [j+1];
      for (const [k,other] of result.entries()) next.push(Math.min(next[k]+1,previous[k+1]+1,previous[k]+Number(char!==other)));
      previous = next;
    }
    const fidelity = 1 - previous.at(-1)/Math.max(source.length,1);
    const passed = row.language === 'unreadable' ? !observed?.text || observed.incomplete
      : row.qr ? extractUrls(observed?.text ?? '').urls.includes(row.qr)
      : !observed?.incomplete && fidelity >= .8 && actual.outcome === expected.outcome;
    const score = scores[row.language] ??= {passed:0,total:0};
    score.total++;
    score.passed+=Number(passed);
    if (!passed) console.error({case:i+1,language:row.language,fidelity:Math.round(fidelity*100),
      expected:expected.outcome, actual:actual.outcome,incomplete:observed?.incomplete});
  }
  const assessable = Object.entries(scores).filter(([key])=>key!=='unreadable').map(([,result])=>result);
  const passCount = assessable.reduce((sum,result)=>sum+result.passed,0);
  const mediaGate = passCount/21>=.9 && scores.unreadable.passed === scores.unreadable.total;
  console.log(JSON.stringify({scope:'Locally rendered synthetic screenshots and harmless QR codes',scores,passCount,mediaGate},null,2));
  if (!mediaGate) process.exitCode=1;
} finally { await rm(dir,{recursive:true,force:true}); }
