import { makeDraft } from './reports.mjs';
import { inputLanguage } from '../web/analysis.mjs';

const examples = {
  km:'បន្ទាន់! សូមផ្ញើលេខកូដផ្ទៀងផ្ទាត់។',
  en:'Urgent! Please send your verification code.',
};
const strings = {
  en:{
    check:'🔎 Check a message', example:'▶ Try a demo', report:'📝 Report a scam', language:'🌐 Language', about:'How checks work',
    home:'🛡 Kapear AI · ការពារ\n\nWelcome! I help you check suspicious messages in Khmer or English.\n\n1. Forward a message, paste a link, or send a QR screenshot.\n2. See what raised concern and how to verify the request.\n\nRemove private details first, including one-time codes. Tap Try a demo to see a fictional example.',
    details:'Kapear checks for warning signs and listed links without opening them. Confidence describes the evidence found. The bot cannot verify a sender’s identity, and a low-concern result does not establish safety. Reporting is a separate, invite-only pilot.',
    send:'Forward a message, paste a link, or send a QR screenshot.',
    reportSend:'Send the text you’d like to contribute. You’ll be able to review and redact it before saving.',
    privatePilot:'Reports are invite-only during the pilot. You can still check messages.',
    noDraft:'This preview expired or was replaced. Start a new report.',
    preview:'Review this redacted sample. Remove any names, codes, or private details the filter missed. If you choose Save report, Kapear’s team can review this text and use approved examples to improve detection.',
    save:'Save report', edit:'Edit text', cancel:'Cancel',
    editPrompt:'Send the corrected text, then review it again.', canceled:'Report canceled.',
    done:'Report saved for private review. To withdraw it, send this command:',
    duplicate:'This sample is already in the review queue. No additional copy was saved.',
    empty:'There is not enough text to save. Send a clearer example without personal details.',
    joined:'You joined the private reporting pilot.', badInvite:'This invitation is invalid, expired, or already used.',
    withdrawn:'Report withdrawn.', unknownReceipt:'No report found for that withdrawal code.',
    media:'Unable to complete all checks. Kapear could not read this attachment. Paste the visible text or link instead.',
  },
  km:{
    check:'🔎 ពិនិត្យសារ', example:'▶ សាកល្បងឧទាហរណ៍', report:'📝 រាយការណ៍សារ', language:'🌐 ភាសា', about:'របៀបពិនិត្យ',
    home:'🛡 Kapear AI · ការពារ\n\nសួស្តី! ខ្ញុំជួយពិនិត្យសារដែលគួរឱ្យសង្ស័យជាភាសាខ្មែរ ឬអង់គ្លេស។\n\nបញ្ជូនបន្តសារ បិទភ្ជាប់តំណ ឬផ្ញើរូបថតអេក្រង់ដែលមានកូដ QR។ សូមលុបព័ត៌មានឯកជន និងលេខកូដផ្ទៀងផ្ទាត់ជាមុន។\n\nចុច «សាកល្បងឧទាហរណ៍» ដើម្បីមើលសារគំរូប្រឌិត។',
    details:'Kapear ពិនិត្យសញ្ញាបោកប្រាស់ និងផ្ទៀងផ្ទាត់តំណដោយមិនបើកតំណនោះ។ លទ្ធផលមិនអាចធានាសុវត្ថិភាពបានទេ។',
    send:'សូមបញ្ជូនបន្តសារ បិទភ្ជាប់តំណ ឬផ្ញើរូបថតអេក្រង់ដែលមានកូដ QR។',
    reportSend:'ផ្ញើអត្ថបទដែលអ្នកចង់ចែករំលែក។ អ្នកអាចពិនិត្យ និងកែសម្រួលមុនរក្សាទុក។',
    privatePilot:'ការរាយការណ៍សម្រាប់អ្នកទទួលការអញ្ជើញប៉ុណ្ណោះ។ អ្នកនៅតែអាចពិនិត្យសារ។',
    noDraft:'ការមើលជាមុននេះផុតកំណត់។ សូមបង្កើតរបាយការណ៍ថ្មី។',
    preview:'សូមពិនិត្យអត្ថបទនេះ និងលុបព័ត៌មានឯកជនដែលនៅសល់។ បើអ្នករក្សាទុក ក្រុម Kapear អាចពិនិត្យ និងប្រើគំរូដែលបានអនុម័ត ដើម្បីកែលម្អការពិនិត្យសារ។',
    save:'រក្សាទុករបាយការណ៍', edit:'កែអត្ថបទ', cancel:'បោះបង់',
    editPrompt:'សូមផ្ញើអត្ថបទដែលបានកែ រួចពិនិត្យម្តងទៀត។', canceled:'បានបោះបង់របាយការណ៍។',
    done:'បានរក្សាទុកសម្រាប់ការពិនិត្យឯកជន។ បើចង់ដករបាយការណ៍ សូមផ្ញើពាក្យបញ្ជានេះ៖',
    duplicate:'គំរូនេះមានក្នុងបញ្ជីពិនិត្យរួចហើយ។',
    empty:'អត្ថបទមិនគ្រប់គ្រាន់។ សូមផ្ញើគំរូដែលគ្មានព័ត៌មានផ្ទាល់ខ្លួន។',
    joined:'អ្នកបានចូលរួមកម្មវិធីសាកល្បង។', badInvite:'ការអញ្ជើញមិនត្រឹមត្រូវ ឬផុតកំណត់។',
    withdrawn:'បានដករបាយការណ៍។', unknownReceipt:'រកមិនឃើញរបាយការណ៍សម្រាប់លេខកូដនេះ។',
    media:'មិនអាចបញ្ចប់ការត្រួតពិនិត្យទាំងអស់។ សូមបិទភ្ជាប់អត្ថបទ ឬតំណជំនួស។',
  },
};
const button = (text,callback_data) => ({text,callback_data});
const keyboard = (...inline_keyboard) => ({inline_keyboard});
const menu = s => keyboard(
  [button(s.example,'example')],
  [button(s.check,'check'),button(s.language,'language')],
  [button(s.about,'about'),button(s.report,'report')],
);

export function createConversation(queue, analyze, render, media, now = () => Date.now()) {
  const sessions = new Map();
  function expire() {
    for (const [id,state] of sessions) if (state.expires <= now()) sessions.delete(id);
  }
  const conversation = async function (item) {
    expire();
    const id = item.chatId;
    if (!sessions.has(id) && sessions.size >= 256) sessions.delete(sessions.keys().next().value);
    const state = sessions.get(id) ?? {};
    state.expires = now() + 10 * 60_000;
    sessions.set(id,state);
    const lang = state.language ?? inputLanguage(item.text ?? '',item.preference);
    const s = strings[lang];
    const text = item.text?.trim();
    const respond = (text,markup = menu(s)) => ({text,markup});
    const preview = draft => respond(s.preview+'\n\n'+draft.text,
      keyboard([button(s.save,'save:'+draft.nonce),button(s.edit,'edit:'+draft.nonce)],[button(s.cancel,'cancel:'+draft.nonce)]));
    function clear() { delete state.draft; delete state.sample; delete state.mode; }

    if (item.action?.startsWith('save:') || item.action?.startsWith('edit:') || item.action?.startsWith('cancel:')) {
      const [action,nonce] = item.action.split(':');
      const draft = state.draft;
      if (!draft || draft.nonce !== nonce || draft.expires <= now()) return respond(s.noDraft);
      if (action === 'cancel') { clear(); return respond(s.canceled); }
      if (action === 'edit') { state.mode = 'edit'; delete state.draft; return respond(s.editPrompt); }
      const outcome = queue.save(id,draft,nonce,now());
      clear();
      return respond(outcome.status === 'saved' ? s.done+'\n/withdraw '+outcome.withdrawal
        : outcome.status === 'duplicate' ? s.duplicate : outcome.status === 'empty' ? s.empty : s.noDraft);
    }
    if (item.action === 'language') return respond(s.language,keyboard([button('ខ្មែរ','lang:km'),button('English','lang:en')]));
    if (['lang:en','lang:km'].includes(item.action)) {
      state.language = item.action.slice(5);
      return {text:strings[state.language].home,markup:menu(strings[state.language])};
    }
    if (item.action === 'check') { clear(); return respond(s.send); }
    if (item.action === 'about') return respond(s.details);
    if (text?.startsWith('/join ')) return respond(queue.join(id,text.slice(6).trim(),now()) ? s.joined : s.badInvite);
    if (text?.startsWith('/withdraw ')) return respond(queue.withdraw(text.slice(10).trim()) ? s.withdrawn : s.unknownReceipt);
    if (text === '/cancel') { clear(); return respond(s.canceled); }
    if (item.action === 'report' || text === '/report') {
      if (!queue.enabled(id)) return respond(s.privatePilot);
      if (item.action && state.sample?.expires > now()) {
        state.draft = {...state.sample}; state.mode = undefined;
        return preview(state.draft);
      }
      clear(); state.mode = 'report';
      return respond(s.reportSend);
    }
    if (!item.action && !item.attachment && (!text || /^\/(?:start|help)(?:@\w+)?(?:\s|$)/u.test(text))) {
      clear(); return respond(s.home);
    }
    const example = item.action === 'example' || text === '/examples';
    if (item.action && !example) return null;
    const extracted = item.attachment ? await media?.(item) : null;
    if (item.attachment && !extracted?.text) return respond(s.media);
    const content = example ? examples[lang] : extracted?.text ?? item.text;
    const inputType = example ? 'synthetic' : extracted ? 'screenshot' : 'text';
    const sample = makeDraft(content,lang,inputType,now());
    if (['report','edit'].includes(state.mode) && !example && queue.enabled(id)) {
      state.draft = sample; state.mode = undefined;
      return sample.text.length >= 5 ? preview(sample) : respond(s.empty);
    }
    delete state.draft;
    state.mode = undefined;
    // Public checks keep no report draft unless the user is in the invited pilot.
    if (queue.enabled(id)) state.sample = sample;
    const started = performance.now();
    const result = await analyze({...item,text:content,entities:example || extracted ? [] : item.entities,
      preference:lang,mediaIncomplete:extracted?.incomplete,partialMedia:extracted?.partialMedia});
    if (state.language) result.lang = state.language;
    const excerpt = extracted && sample.text ? '\n\n'+(lang==='km'?'អត្ថបទដែលបានអាន៖ ':'Extracted text: ')+sample.text.slice(0,220)
      +(extracted.qrCount ? '\n'+(lang==='km'?'តំណ QR ដែលបានអាន៖ ':'QR links read: ')+extracted.qrCount : '') : '';
    const samplePreview = example
      ? (lang==='km'?'សារគំរូប្រឌិត':'Fictional example message')+'\n“'+content+'”\n\n'
      : '';
    return {...respond(samplePreview+render(result)+excerpt),result,elapsed:performance.now()-started};
  };
  return Object.assign(conversation,{expire});
}
