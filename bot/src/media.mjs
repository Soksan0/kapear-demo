import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalUrl } from '../web/analysis.mjs';

const run = promisify(execFile);
const maxSize = 5 * 1024 * 1024;
const helper = fileURLToPath(new URL('../data/image-scan',import.meta.url));
const languages = fileURLToPath(new URL('../data/tessdata/',import.meta.url));
export function parseOCR(tsv) {
  const words = tsv.split('\n').slice(1).map(line => line.split('\t'))
    .filter(row => row[0] === '5' && row[11]?.trim())
    .map(row=>({text:row[11], confidence:Number(row[10])}));
  const confidence = words.length ? words.reduce((sum,word)=>sum+word.confidence,0)/words.length : 0;
  return {text:words.map(word=>word.text).join(' '),confidence};
}

export async function inspectImage(bytes, { execute=run, temp=tmpdir(), ocrEnabled=true }={}) {
  if (!bytes?.length || bytes.length > maxSize) return null;
  const dir = await mkdtemp(join(temp,'kapear-'));
  try {
    const initial = join(dir,'input');
    const image = join(dir,'normalized.png');
    await writeFile(initial,bytes,{mode:0o600});
    const result = await execute(helper,[initial,image],{timeout:6000,maxBuffer:64*1024});
    const payloads = JSON.parse(result.stdout);
    const qr = payloads.map(value => canonicalUrl(value)).filter(Boolean);
    let ocr = {text:'',confidence:0};
    for (const mode of ocrEnabled ? ['11','6'] : []) {
      try {
        const tsv = await execute('tesseract',[image,'stdout','--tessdata-dir',languages,'-l','eng+khm','--psm',mode,'tsv'],
          {timeout:4500,maxBuffer:192*1024});
        const candidate = parseOCR(tsv.stdout);
        if (candidate.confidence > ocr.confidence) ocr = candidate;
        if (ocr.confidence >= 80) break;
      } catch {}
    }
    return {text:[ocr.text,...qr].filter(Boolean).join('\n'),qrCount:qr.length,partialMedia:!ocrEnabled,
      incomplete:payloads.length !== qr.length || (ocr.confidence < 65 && (!qr.length || !!ocr.text))};
  } catch { return null; }
  finally { await rm(dir,{recursive:true,force:true}); }
}

export function telegramImageReader(call, token, ocrEnabled, send=fetch) {
  return async item => {
    if (!item.photo?.file_id || item.photo.file_size > maxSize) return null;
    try {
      const file = await call('getFile',{file_id:item.photo.file_id});
      if (file.file_size > maxSize || !/^(?:photos|documents)\/[\w.-]+\.(?:jpe?g|png)$/i.test(file.file_path ?? '')) return null;
      const r = await send('https://api.telegram.org/file/bot'+token+'/'+file.file_path,
        {redirect:'error',signal:AbortSignal.timeout(9000)});
      if (!r.ok || !r.body || Number(r.headers.get('content-length')) > maxSize) return null;
      const pieces = [];
      let size=0;
      for await (const piece of r.body) {
        size += piece.length;
        if (size > maxSize) return null;
        pieces.push(piece);
      }
      return await inspectImage(Buffer.concat(pieces),{ocrEnabled});
    } catch { return null; }
  };
}
