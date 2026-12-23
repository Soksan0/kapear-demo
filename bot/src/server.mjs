import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { openSnapshot, summary } from './snapshot.mjs';

const db = openSnapshot();
const assets = new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/styles.css', ['styles.css','text/css; charset=utf-8']],
  ['/app.mjs', ['app.mjs','text/javascript; charset=utf-8']],
  ['/analysis.mjs', ['analysis.mjs','text/javascript; charset=utf-8']],
  ['/fixtures.mjs', ['fixtures.mjs','text/javascript; charset=utf-8']],
]);
const server = createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405, { Allow:'GET, HEAD' }); res.end(); return; }
  const path = req.url.split('?')[0];
  if (path === '/snapshot.json') {
    res.writeHead(200, { 'Content-Type':'application/json', 'Cache-Control':'no-store' });
    return res.end(req.method === 'HEAD' ? undefined : JSON.stringify(summary(db)));
  }
  const asset = assets.get(path);
  if (!asset) { res.writeHead(404); return res.end(); }
  try {
    const body = await readFile(new URL('../web/' + asset[0], import.meta.url));
    res.writeHead(200, { 'Content-Type':asset[1] });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(500); res.end(); }
});
server.listen(Number(process.env.PORT || 4177),'127.0.0.1',() => console.log('Kapear preview: http://127.0.0.1:' + server.address().port));
for (const sig of ['SIGINT','SIGTERM']) process.once(sig,() => server.close(() => db.close()));
