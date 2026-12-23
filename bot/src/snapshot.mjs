import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { canonicalUrl } from '../web/analysis.mjs';

export const fingerprint = value => createHash('sha256').update(value).digest('hex');
const dir = new URL('../data/', import.meta.url);
export function openSnapshot() {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(fileURLToPath(new URL('kapear.sqlite', dir)));
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
  initialize(db);
  return db;
}

export function initialize(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS indicators (
      digest TEXT PRIMARY KEY, source_id TEXT, submitted TEXT, verified TEXT, online INTEGER, target TEXT
    );
    CREATE TABLE IF NOT EXISTS metadata (id INTEGER PRIMARY KEY CHECK (id = 1), info TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS metrics (
      day TEXT, outcome TEXT, count INTEGER, total_ms INTEGER, PRIMARY KEY (day,outcome)
    );
  `);
}

export function parseCsv(input) {
  const rows = [];
  let row = [], value = '', quoted = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i+1] === '"') { value += '"'; i++; }
      else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"' && !value) quoted = true;
    else if (c === ',') { row.push(value); value = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && input[i+1] === '\n') i++;
      if (row.length || value) rows.push([...row, value]);
      row = [];
      value = '';
    } else value += c;
  }
  if (quoted) throw new Error('Malformed CSV');
  if (row.length || value) rows.push([...row, value]);
  return rows;
}

export function replaceSnapshot(db, csv, now = new Date()) {
  const [header, ...rows] = parseCsv(csv.replace(/^\uFEFF/, ''));
  const fields = ['phish_id','url','submission_time','verified','verification_time','online','target'];
  if (!header || fields.some(field => !header.includes(field))) throw new Error('Unexpected PhishTank columns');
  const [id, url, submitted, isVerified, verified, online, target] = fields.map(field => header.indexOf(field));
  const insert = db.prepare('INSERT OR IGNORE INTO indicators VALUES (?, ?, ?, ?, 1, ?)');
  let eligible = 0, unique = 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('DELETE FROM indicators');
    for (const row of rows) {
      if (row.length !== header.length || row[isVerified] !== 'yes' || row[online] !== 'yes') continue;
      const canonical = canonicalUrl(row[url]);
      if (!canonical) continue;
      eligible++;
      unique += Number(insert.run(fingerprint(canonical), row[id], row[submitted], row[verified], row[target]).changes);
    }
    if (!unique) throw new Error('No verified indicators. Prior snapshot preserved.');
    const info = { provider:'PhishTank', importedAt:now.toISOString(), sourceRows:rows.length, eligibleRows:eligible, uniqueRows:unique };
    db.prepare('INSERT OR REPLACE INTO metadata VALUES (1, ?)').run(JSON.stringify(info));
    db.exec('COMMIT');
    return info;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function summary(db) {
  const row = db.prepare('SELECT info FROM metadata WHERE id = 1').get();
  return row ? JSON.parse(row.info) : null;
}

export function lookup(db, urls, now = Date.now()) {
  if (!urls.length) return 'skipped';
  const snapshot = summary(db);
  if (!snapshot) return 'unavailable';
  const find = db.prepare('SELECT 1 FROM indicators WHERE digest = ?');
  if (urls.some(url => find.get(fingerprint(url)))) return 'match';
  return now - Date.parse(snapshot.importedAt) <= 72 * 3_600_000 ? 'clear' : 'unavailable';
}

export function countOutcome(db, outcome, elapsed) {
  db.prepare(`INSERT INTO metrics VALUES (date('now','+7 hours'), ?, 1, ?)
    ON CONFLICT(day,outcome) DO UPDATE SET count = count + 1, total_ms = total_ms + excluded.total_ms`)
    .run(outcome, Math.round(elapsed));
}
