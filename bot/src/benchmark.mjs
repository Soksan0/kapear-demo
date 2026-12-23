import { readFile } from 'node:fs/promises';
import { demoAnalyze } from '../web/fixtures.mjs';
const tests = JSON.parse(await readFile(new URL('../test/heldout.json',import.meta.url),'utf8'));
const rows = Object.entries(tests).map(([language,labels])=>{
  let tp=0,fp=0,tn=0,fn=0,incomplete=0;
  for (const [label, texts] of Object.entries(labels)) for (const text of texts) {
    const result = demoAnalyze(text);
    const flagged = ['suspicious','known'].includes(result.outcome);
    if (result.outcome === 'incomplete') incomplete++;
    if (label === 'scam') flagged ? tp++ : fn++;
    else flagged ? fp++ : tn++;
  }
  return {language,tp,fp,tn,fn,incomplete,precision:tp/(tp+fp),recall:tp/(tp+fn)};
});
console.log(JSON.stringify({scope:'Synthetic text only, Khmer and mixed labels unreviewed',rows},null,2));
