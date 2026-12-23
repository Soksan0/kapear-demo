import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { copy, evidenceCopy } from '../web/analysis.mjs';
import { analyzeSubmitted } from './checks.mjs';
import { openSnapshot, countOutcome, summary } from './snapshot.mjs';
import { settings } from './settings.mjs';
import { openReports } from './reports.mjs';
import { createConversation } from './conversation.mjs';
import { telegramImageReader } from './media.mjs';

const advisory = 'https://developers.google.com/safe-browsing/reference/Appropriate.Usage';
export const welcome = `Kapear AI | ពិនិត្យសារគួរឱ្យសង្ស័យ

Forward or paste suspicious text or a link. Kapear checks only what you send in this chat. Links are never opened. Kapear keeps only daily outcome and timing totals.
When enabled, Google may receive redacted text (Gemini) or short URL hash prefixes (Safe Browsing). Redaction can miss private details. Remove personal information and never send passwords or verification codes.

សូមបញ្ជូនបន្ត ឬបិទភ្ជាប់សារ ឬតំណគួរឱ្យសង្ស័យ។ Kapear ពិនិត្យតែអ្វីដែលអ្នកផ្ញើ ហើយមិនបើកតំណទេ។ Google អាចទទួលអត្ថបទដែលបានលុបព័ត៌មានផ្ទាល់ខ្លួន ឬតំណសាធារណៈ ដើម្បីពិនិត្យ។ សូមលុបព័ត៌មានឯកជនជាមុន ហើយកុំផ្ញើពាក្យសម្ងាត់ ឬលេខកូដផ្ទៀងផ្ទាត់។`;

export function submitted(update) {
  const callback = update?.callback_query;
  if (callback?.message?.chat?.type === 'private' && Number.isSafeInteger(callback.from?.id)
      && callback.message.chat.id === callback.from.id && typeof callback.data === 'string'
      && typeof callback.id === 'string') return {chatId:callback.from.id,callbackId:callback.id,
        action:callback.data,preference:callback.from.language_code};
  const message = update?.message;
  if (message?.chat?.type !== 'private' || !Number.isSafeInteger(message.chat.id) || message.from?.is_bot) return null;
  if (typeof message.text !== 'string') {
    const photo = message.photo?.at(-1) ?? (['image/png','image/jpeg'].includes(message.document?.mime_type) ? message.document : undefined);
    return {chatId:message.chat.id,attachment:true,photo,preference:message.from?.language_code};
  }
  return { chatId:message.chat.id, text:message.text.trim() === '' ? '' : message.text, entities:message.entities ?? [], preference:message.from?.language_code };
}

export function format(result) {
  const t = copy[result.lang] ?? copy.en;
  const [title, defaultAdvice] = t[result.outcome];
  const cues = result.cues.map(cue => t[cue]).filter(Boolean).slice(0,3);
  const km = result.lang === 'km';
  const advice = result.outcome === 'known' ? defaultAdvice : result.cues.includes('credentials')
    ? (km ? 'កុំចែករំលែកលេខកូដ។ បើកកម្មវិធីផ្លូវការដោយផ្ទាល់។' : 'Keep your verification code private. Open the official app directly.')
    : result.cues.includes('advance_payment')
      ? (km ? 'កុំផ្ទេរប្រាក់។ ផ្ទៀងផ្ទាត់សំណើតាមប្រភពផ្លូវការ។' : 'Pause the payment and verify the request through an official channel.')
      : defaultAdvice;
  const icon = {known:'⛔',suspicious:'⚠️',incomplete:'🔎',no_known:'ℹ️'}[result.outcome];
  const sourceLines = ['feed','reputation','model']
    .filter(n => !['skipped','unconfigured'].includes(result[n])).map(n => `${t[n]}: ${t[result[n]]}`);
  if (result.snapshotAt && result.feed !== 'skipped') sourceLines.push(
    'PhishTank · ' + new Intl.DateTimeFormat(km?'km-KH':'en-GB',{dateStyle:'medium',timeZone:'Asia/Phnom_Penh'}).format(new Date(result.snapshotAt)));
  return [
    icon + ' ' + title,
    evidenceCopy[km?'km':'en'][result.evidence],
    cues.length ? (km ? 'សញ្ញាដែលបានរកឃើញ' : 'Why Kapear flagged it') + '\n' + cues.map(cue => '• ' + cue).join('\n') : '',
    (km ? 'អ្វីដែលអ្នកអាចធ្វើ' : 'What to do') + '\n' + advice,
    [result.partialMedia
      ? (km?'បានពិនិត្យតំណ QR។ អត្ថបទជុំវិញកូដមិនបានអានទេ។':'QR link checked. Surrounding text was not read.')
      : (km?'បានពិនិត្យតាមក្បួនសម្គាល់សញ្ញាក្នុងសារ។':'Message cues checked with Kapear’s local rules.'), ...sourceLines].join('\n'),
    result.reputation === 'match' ? 'Advisory provided by Google · ' + advisory : '',
  ].filter(Boolean).join('\n\n');
}

export function telegramClient(token, send = fetch) {
  return async (method, body, timeout = 9000) => {
    let response;
    try {
      response = await send('https://api.telegram.org/bot' + token + '/' + method, {
        method:'POST', redirect:'error', headers:{'Content-Type':'application/json'},
        body:JSON.stringify(body), signal:AbortSignal.timeout(timeout),
      });
      const data = await response.json();
      if (response.ok && data.ok) return data.result;
    } catch {}
    const error = new Error('Telegram request failed');
    error.status = response?.status;
    if (response?.headers.get('retry-after')) error.retryAfter = Number(response.headers.get('retry-after'));
    throw error;
  };
}

export function limitByMinute(now = () => Date.now()) {
  let window, total = 0;
  const counts = new Map();
  return chatId => {
    const minute = Math.floor(now() / 60_000);
    if (minute !== window) { window = minute; total = 0; counts.clear(); }
    const mine = counts.get(chatId) ?? 0;
    if (total >= 30 || mine >= 4) return false;
    counts.set(chatId, mine + 1);
    total++;
    return true;
  };
}

async function run() {
  const options = settings();
  if (!/^\d+:[\w-]+$/.test(options.token ?? '')) {
    console.error('Telegram token missing. Run npm run setup:secrets in Terminal.');
    process.exitCode = 1;
    return;
  }
  const call = telegramClient(options.token);
  const bot = await call('getMe', {});
  if (bot.username?.toLowerCase() !== 'kapearai_bot') throw new Error('Token does not belong to @KapearAI_bot.');
  const webhook = await call('getWebhookInfo', {});
  if (webhook.url) throw new Error('A webhook is active. Disable it before using polling.');
  const db = openSnapshot();
  const reports = openReports();
  const conversation = createConversation(reports,
    item => analyzeSubmitted(item,db,{...options,snapshotAt:() => summary(db)?.importedAt}),
    format,telegramImageReader(call,options.token,options.screenshots));
  if (!summary(db)) console.log('No PhishTank snapshot. URL checks may be incomplete.');
  console.log('Polling @KapearAI_bot. Gemini: ' + (options.geminiKey ? 'configured' : 'missing')
    + '. Safe Browsing: ' + (options.browsingKey ? 'configured' : 'missing') + '.');
  let stop = false, offset, consecutiveErrors = 0;
  process.once('SIGTERM', () => { stop = true; });
  process.once('SIGINT', () => { stop = true; });
  const permit = limitByMinute();
  const permitAction = limitByMinute();
  const housekeeping = setInterval(() => {
    conversation.expire();
    try { reports.expire(); } catch {}
  },60_000).unref();
  try {
    while (!stop) {
      try {
        const batch = await call('getUpdates',{ offset, timeout:15, limit:10, allowed_updates:['message','callback_query'] },20_000);
        for (const update of batch) {
          if (stop) break;
          const item = submitted(update);
          const callbackAllowed = item?.callbackId ? permitAction(item.chatId) : false;
          if (item?.callbackId) {
            const notice = callbackAllowed ? {} : {text:item.preference === 'km'
              ? 'សូមរង់ចាំបន្តិច ហើយព្យាយាមម្តងទៀត។' : 'Too many taps. Wait a moment and try again.'};
            try { await call('answerCallbackQuery',{callback_query_id:item.callbackId,...notice},2500); } catch {}
          }
          if (item && (item.callbackId ? callbackAllowed : update.message.date * 1000 > Date.now() - 10 * 60_000 && permit(item.chatId))) {
            const reply = await conversation(item);
            if (reply) {
              try {
                await call('sendMessage',{chat_id:item.chatId,text:reply.text,reply_markup:reply.markup,link_preview_options:{is_disabled:true}});
                if (reply.result) try { countOutcome(db,reply.result.outcome,reply.elapsed); } catch {}
              } catch (error) {
                if (![400,403].includes(error.status)) throw error;
                console.error('Telegram permanently rejected a reply. Continuing with the next update.');
              }
            }
          }
          offset = update.update_id + 1;
        }
        consecutiveErrors = 0;
      } catch (error) {
        if (error.status === 409) throw new Error('Another Telegram poller or webhook is active.');
        if (error.status === 401) throw new Error('Telegram rejected the token.');
        consecutiveErrors++;
        console.error('Telegram polling or response failed. Retrying without logging message data.');
        await pause(error.retryAfter ? Math.min(error.retryAfter,60) * 1000 : Math.min(30_000,1000 * 2 ** Math.min(consecutiveErrors,5)));
      }
    }
  } finally { clearInterval(housekeeping); reports.close(); db.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(error => {
    console.error(['Token does not belong to @KapearAI_bot.','A webhook is active. Disable it before using polling.',
      'Another Telegram poller or webhook is active.','Telegram rejected the token.'].includes(error.message)
      ? error.message : 'Bot startup failed. Check the token, connection and local database.');
    process.exitCode = 1;
  });
}
