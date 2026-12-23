import { createHash, createHmac, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { redact } from './checks.mjs';

const hash = text => createHash('sha256').update(text).digest('hex');
const code = () => randomBytes(18).toString('base64url');
export const draftLifetime = 10 * 60_000;

export function reportText(value) {
  return redact(value.normalize('NFKC').replace(/[\p{Cf}]/gu,''))
    .replace(/\b(?:t\.me|telegram\.me)\/\S+/gi,'[link]')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+|\b(?:mailto|tel|tg):\S+/gi,'[link]')
    .replace(/\b(?:account|card|pin|otp|passcode|password)\s*(?:no\.?|number|[:=#])\s*[\w -]{3,30}/gi,'[private detail]')
    .trim();
}

export function openReports() {
  const dir = new URL('../data/',import.meta.url);
  mkdirSync(dir,{recursive:true,mode:0o700});
  const path = fileURLToPath(new URL('reports.sqlite',dir));
  const db = new DatabaseSync(path);
  chmodSync(path,0o600);
  return createReports(db);
}

export function createReports(db) {
  db.exec('PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS pilot_config (id INTEGER PRIMARY KEY CHECK(id=1), salt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS pilot_invites (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS pilot_members (digest TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY, text TEXT NOT NULL, language TEXT NOT NULL, input_type TEXT NOT NULL,
      consented INTEGER NOT NULL, fingerprint TEXT UNIQUE NOT NULL, withdrawal TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL DEFAULT 'pending', category TEXT, campaign TEXT, split TEXT
    );
  `);
  db.prepare('INSERT OR IGNORE INTO pilot_config VALUES (1,?)').run(code());
  const salt = db.prepare('SELECT salt FROM pilot_config').get().salt;
  const member = id => createHmac('sha256',salt).update(String(id)).digest('hex');
  const expire = (now = Date.now()) => {
    db.prepare("DELETE FROM reports WHERE label='pending' AND consented < ?").run(now - 30 * 86400_000);
    db.prepare('DELETE FROM pilot_invites WHERE expires <= ?').run(now);
  };
  const local = {
    invite(now = Date.now()) {
      const token = code();
      db.prepare('INSERT INTO pilot_invites VALUES (?,?)').run(hash(token),now + 7 * 86400_000);
      return token;
    },
    join(id, token, now = Date.now()) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const used = db.prepare('DELETE FROM pilot_invites WHERE digest=? AND expires>?').run(hash(token),now).changes;
        if (used) db.prepare('INSERT OR IGNORE INTO pilot_members VALUES (?)').run(member(id));
        db.exec('COMMIT');
        return Boolean(used);
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    enabled(id) { return Boolean(db.prepare('SELECT 1 FROM pilot_members WHERE digest=?').get(member(id))); },
    save(chatId,draft,confirmedNonce,now = Date.now()) {
      if (!local.enabled(chatId) || !draft || draft.nonce !== confirmedNonce || draft.expires <= now) return {status:'denied'};
      const clean = reportText(draft.text);
      if (clean.length < 5) return {status:'empty'};
      expire(now);
      const withdrawal = code();
      const fingerprint = hash(clean.toLowerCase().replace(/\s+/gu,' '));
      const written = db.prepare('INSERT OR IGNORE INTO reports (text,language,input_type,consented,fingerprint,withdrawal) VALUES (?,?,?,?,?,?)')
        .run(clean,draft.language,draft.inputType,now,fingerprint,hash(withdrawal)).changes;
      return written ? {status:'saved',withdrawal} : {status:'duplicate'};
    },
    withdraw(token) { return Boolean(db.prepare('DELETE FROM reports WHERE withdrawal=?').run(hash(token)).changes); },
    list() {
      expire();
      return db.prepare('SELECT id,text,language,input_type,consented,label,category,campaign,split FROM reports ORDER BY consented,id').all();
    },
    counts() {
      expire();
      return db.prepare('SELECT label,count(*) AS count FROM reports GROUP BY label').all();
    },
    publicCounts() {
      expire();
      return db.prepare("SELECT count(*) AS received, count(CASE WHEN label IN ('scam','benign') THEN 1 END) AS reviewed FROM reports WHERE input_type <> 'synthetic'").get();
    },
    review(id,label,category,campaign,split) {
      expire();
      if (label === 'reject') return Number(db.prepare('DELETE FROM reports WHERE id=?').run(id).changes);
      if (label === 'uncertain') return Number(db.prepare("UPDATE reports SET label='uncertain',category=NULL,campaign=NULL,split=NULL WHERE id=?").run(id).changes);
      if (!['scam','benign'].includes(label) || !/^[a-z0-9_-]{2,55}$/i.test(campaign ?? '')
          || !['development','evaluation'].includes(split) || (label === 'scam' && !/^[a-z0-9_-]{2,40}$/i.test(category ?? ''))) throw new Error('Label, group, split and scam category required.');
      if (db.prepare('SELECT 1 FROM reports WHERE campaign=? AND split<>? AND id<>?').get(campaign,split,id)) throw new Error('Keep the campaign in one split.');
      return Number(db.prepare('UPDATE reports SET label=?,category=?,campaign=?,split=? WHERE id=?').run(label,label === 'scam' ? category : null,campaign,split,id).changes);
    },
    expire,
    close() { db.close(); },
  };
  return local;
}

export function makeDraft(text,language,inputType,now = Date.now()) {
  return {text:reportText(text).slice(0,1800),language,inputType,expires:now+draftLifetime,nonce:randomBytes(9).toString('base64url')};
}
