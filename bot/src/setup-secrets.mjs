import { chmodSync, existsSync, renameSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { secretsPath } from './settings.mjs';

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error('Run npm run setup:secrets in your Terminal. Values are entered without echo.');
  process.exit(1);
}
if (existsSync(secretsPath)) process.loadEnvFile(secretsPath);
const names = [
  ['TELEGRAM_BOT_TOKEN','BotFather token', /^\d+:\w[\w-]+$/],
  ['GEMINI_API_KEY','Gemini key (optional)', /^[\w-]+$/],
  ['GOOGLE_SAFE_BROWSING_API_KEY','Safe Browsing key (optional)', /^[\w-]+$/],
];
const updateEcho = value => spawnSync('stty', [value], { stdio:'inherit' }).status === 0;
console.log('Input is hidden. Press Enter to keep an existing value or skip a key.');
const tty = createInterface({ input:process.stdin, terminal:false });
const lines = tty[Symbol.asyncIterator]();
const values = [];
let stage = 'hide Terminal input';
try {
  if (!updateEcho('-echo')) throw new Error();
  process.once('SIGINT', () => { updateEcho('echo'); process.exit(130); });
  const only = process.argv.includes('--telegram-only') ? 'TELEGRAM_BOT_TOKEN'
    : process.argv.includes('--gemini-only') ? 'GEMINI_API_KEY' : null;
  for (const [name, description, pattern] of names) {
    const previous = process.env[name];
    let value = '';
    if (name === 'GEMINI_API_KEY' && only === name && process.argv.includes('--from-clipboard')) {
      stage = 'read a Gemini API key from the clipboard';
      const clipboard = spawnSync('pbpaste', [], { encoding:'utf8', maxBuffer:8192 });
      if (clipboard.status !== 0) throw new Error();
      const raw = clipboard.stdout.trim();
      value = raw.match(/\bAIza[\w-]{35}\b/)?.[0] ?? raw;
      if (!pattern.test(value)) {
        console.error('The clipboard does not contain a recognizable key. Copy the key itself from Google AI Studio.');
        throw new Error();
      }
    } else if (!only || name === only) {
      stage = 'read ' + description;
      while (true) {
        process.stdout.write(description + ': ');
        const entry = await lines.next();
        if (entry.done) throw new Error();
        value = entry.value
          .replace(/\x1b\[(?:200|201)~/g, '')
          .replace(/[\u200B-\u200F\uFEFF]/g, '')
          .trim()
          .replace(/^export\s+/, '')
          .replace(new RegExp('^' + name + '\\s*=\\s*'), '')
          .replace(/^(['"])(.*)\1$/, '$2')
          .trim();
        process.stdout.write('\n');
        if (!value || pattern.test(value)) break;
        console.log('Paste just the credential value, or press Enter to skip.');
      }
    }
    if (value || (previous && pattern.test(previous))) values.push(name + '=' + (value || previous));
  }
  stage = 'write the local secrets file';
  const temp = secretsPath + '.' + String(process.pid);
  writeFileSync(temp, values.join('\n') + '\n', { mode:0o600, flag:'wx' });
  renameSync(temp,secretsPath);
  chmodSync(secretsPath,0o600);
  console.log('Saved in the ignored local secrets file. You can start the bot now.');
  if (only === 'GEMINI_API_KEY') console.log(values.some(value => value.startsWith('GEMINI_API_KEY='))
    ? 'Gemini key is present.' : 'Gemini was skipped. No Gemini key was saved.');
} catch (error) {
  const code = /^[A-Z][A-Z0-9_]+$/.test(error.code ?? '') ? ' (' + error.code + ')' : '';
  console.error('Could not ' + stage + code + '. Existing credentials were not changed before the save step.');
  process.exitCode = 1;
} finally {
  updateEcho('echo');
  tty.close();
}
