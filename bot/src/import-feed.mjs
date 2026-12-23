import { gunzipSync } from 'node:zlib';
import { openSnapshot, replaceSnapshot, summary } from './snapshot.mjs';

const url = 'https://data.phishtank.com/data/online-valid.csv.gz';
const db = openSnapshot();
try {
  const previous = summary(db);
  if (previous && Date.now() - Date.parse(previous.importedAt) < 12 * 3_600_000) {
    console.log(JSON.stringify(previous, null, 2));
  } else {
    const options = {
      headers: { 'User-Agent':'phishtank/kapear-hackathon' },
      redirect:'manual', signal:AbortSignal.timeout(25_000),
    };
    let result = await fetch(url, options);
    if (result.status === 302) {
      const location = new URL(result.headers.get('location'));
      await result.body?.cancel();
      if (location.origin !== 'https://cdn.phishtank.com'
        || location.pathname !== '/datadumps/verified_online.csv.gz') throw new Error('Unexpected feed redirect');
      result = await fetch(location, { ...options, redirect:'error' });
    }
    if (!result.ok || !result.body) throw new Error('Feed request failed');
    const chunks = [];
    let length = 0;
    for await (const chunk of result.body) {
      length += chunk.length;
      if (length > 16 * 1024 * 1024) throw new Error('Feed too large');
      chunks.push(chunk);
    }
    const buffer = Buffer.concat(chunks);
    const plain = buffer[0] === 0x1f && buffer[1] === 0x8b
      ? gunzipSync(buffer, { maxOutputLength: 64 * 1024 * 1024 }) : buffer;
    console.log(JSON.stringify(replaceSnapshot(db, plain.toString('utf8')), null, 2));
  }
} catch {
  console.error('PhishTank import failed. Any prior snapshot is still active.');
  process.exitCode = 1;
} finally {
  db.close();
}
