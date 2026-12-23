import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { getDomain } from 'tldts';

const threats = new Set(['MALWARE','SOCIAL_ENGINEERING','UNWANTED_SOFTWARE','POTENTIALLY_HARMFUL_APPLICATION']);
const cacheByTransport = new WeakMap();
const fullHash = value => createHash('sha256').update(value).digest();
const escape = input => [...Buffer.from(input,'latin1')].map(value => value <=32 || value>=127 || value===35 || value===37
  ? '%'+value.toString(16).toUpperCase().padStart(2,'0') : String.fromCharCode(value)).join('');
function unescapeBytes(input) {
  let value = Buffer.from(input).toString('latin1');
  while (/%[0-9a-f]{2}/i.test(value)) value = value.replace(/%([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
  return value;
}

export function expressions(value) {
  const url = new URL(value);
  let host = url.hostname.replace(/^\.+|\.+$/g,'').replace(/\.+/g,'.');
  if (isIP(host.replace(/^\[|\]$/g,'')) || !host.includes('.')
      || ['local','localhost','test','invalid','example','internal'].includes(host.split('.').at(-1))) return [];
  const base = getDomain(host,{allowPrivateDomains:true});
  if (!base) return [];
  const hosts = [host];
  let suffix = base;
  while (suffix !== host && hosts.length < 5) {
    hosts.push(suffix);
    const remaining = host.slice(0,-suffix.length-1).split('.');
    suffix = remaining.at(-1)+'.'+suffix;
  }
  const decodedPath = unescapeBytes(url.pathname);
  const segments = [];
  for (const part of decodedPath.split('/')) {
    if (part === '..') segments.pop();
    else if (part && part !== '.') segments.push(part);
  }
  const trailing = /(?:\/|\/\.\.?)$/.test(decodedPath);
  const path = '/'+segments.map(escape).join('/')+(segments.length && trailing ? '/' : '');
  const query = escape(unescapeBytes(url.search));
  const dirs = ['/'];
  for (let i=1; i<=3 && i<segments.length; i++) dirs.push('/'+segments.slice(0,i).map(escape).join('/')+'/');
  const paths = [...new Set([path,path+query,...dirs])];
  return hosts.flatMap(name=>paths.map(part=>name+part));
}

export async function hashReputation(urls,key,send=fetch) {
  if (!urls.length) return 'skipped';
  if (!key) return 'unconfigured';
  try {
    const candidates = urls.map(expressions);
    const fulls = new Map();
    for (const text of candidates.flat()) {
      const bytes = fullHash(text), prefix = bytes.subarray(0,4).toString('base64');
      if (!fulls.has(prefix)) fulls.set(prefix,new Set());
      fulls.get(prefix).add(bytes.toString('base64'));
    }
    if (!fulls.size) return 'unavailable';
    if (!cacheByTransport.has(send)) cacheByTransport.set(send,new Map());
    const cache = cacheByTransport.get(send), now = Date.now();
    for (const [prefix,item] of cache) if (item.until <= now) cache.delete(prefix);
    const misses = [...fulls.keys()].filter(prefix=>!cache.has(prefix));
    const found = new Map();
    while (misses.length) {
      const batch = misses.splice(0,30);
      const endpoint = new URL('https://safebrowsing.googleapis.com/v5/hashes:search');
      for (const prefix of batch) endpoint.searchParams.append('hashPrefixes',prefix);
      const response = await send(endpoint.href,{headers:{'x-goog-api-key':key},redirect:'error',signal:AbortSignal.timeout(3500)});
      if (!response.ok) return 'unavailable';
      const body = await response.json();
      if (typeof body?.cacheDuration !== 'string' || !/^\d+(?:\.\d+)?s$/.test(body.cacheDuration)
          || (body.fullHashes !== undefined && !Array.isArray(body.fullHashes))) return 'unavailable';
      const until = now+Math.min(86400_000,parseFloat(body.cacheDuration)*1000);
      for (const prefix of batch) found.set(prefix,[]);
      for (const entry of body.fullHashes ?? []) {
        const digest = Buffer.from(entry.fullHash ?? '','base64');
        if (digest.length === 32 && entry.fullHashDetails?.some(detail=>threats.has(detail.threatType)
          && (detail.attributes ?? []).every(attribute=>['CANARY','FRAME_ONLY'].includes(attribute)))) {
          found.get(digest.subarray(0,4).toString('base64'))?.push(digest.toString('base64'));
        }
      }
      for (const prefix of batch) cache.set(prefix,{until,hashes:found.get(prefix)});
      while(cache.size>4096) cache.delete(cache.keys().next().value);
    }
    for (const [prefix,values] of fulls) {
      if ((found.get(prefix) ?? cache.get(prefix)?.hashes ?? []).some(hash=>values.has(hash))) return 'match';
    }
    return candidates.some(values=>!values.length) ? 'unavailable' : 'clear';
  } catch { return 'unavailable'; }
}
