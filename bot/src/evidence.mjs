import { performance } from 'node:perf_hooks';
import { copy } from '../web/analysis.mjs';
import { fixtures, demoAnalyze } from '../web/fixtures.mjs';
import { openSnapshot, summary } from './snapshot.mjs';

const db = openSnapshot();
const tests = fixtures.map(item => {
  const begin = performance.now();
  const actual = demoAnalyze(item.text, item.failure).outcome;
  return { case:item.name, expected:copy.en[item.expected][0], actual:copy.en[actual][0],
    passed:actual === item.expected, localMilliseconds:Math.round((performance.now()-begin)*1000)/1000 };
});
console.log(JSON.stringify({ testScope:'Synthetic scoring only. Latency excludes Telegram and external providers.',
  inputExamples:tests.length, passed:tests.filter(t => t.passed).length,
  falsePositivesOnBenignCases:tests.filter(t => t.expected === copy.en.no_known[0] && [copy.en.suspicious[0],copy.en.known[0]].includes(t.actual)).length,
  feed:summary(db), tests },null,2));
db.close();
if (tests.some(t => !t.passed)) process.exitCode = 1;
