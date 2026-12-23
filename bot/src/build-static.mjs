import { cp, mkdir, writeFile } from 'node:fs/promises';
import { openSnapshot, summary } from './snapshot.mjs';
import { openReports } from './reports.mjs';

const output = new URL('../dist/', import.meta.url);
await mkdir(output,{recursive:true});
await cp(new URL('../web/',import.meta.url),output,{recursive:true});
const db = openSnapshot();
const reports = openReports();
try { await writeFile(new URL('snapshot.json',output),JSON.stringify(summary(db))+'\n');
  await writeFile(new URL('pilot.json',output),JSON.stringify({...reports.publicCounts(),asOf:new Date().toISOString()})+'\n'); }
finally { db.close(); reports.close(); }
