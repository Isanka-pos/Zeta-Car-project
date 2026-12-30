'use strict';
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Bot, InlineKeyboard, InputFile } = require('grammy');
const { ai } = require('./ai');
const news = require('./news');
const { PERSONA, emoji, identity, fixIntro, decorate } = require('./persona');
const { extract, format } = require('./format');
const stats = require('./stats');
const { checkLinks, findLinks } = require('./links');
const { isSinglish, chosenLanguage, RULES, TEXT } = require('./language');
const { upscale, wantsEnhance, MAX_INPUT } = require('./enhance');
const web = require('./web');
const db = require('./db');
const { SavedMap } = require('./store');
const { wantsNewImage } = require('./intent');
const coder = require('./coder');
const images = require('./images');
const admin = require('./admin');
const supun = require('./supun');
const { TOOL_RULE, toolCall, runTool, lastAnswer } = require('./tools');
const { sayIntent } = require('./voice');

const TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const PHOTO = (process.env.WELCOME_PHOTO || '').trim();
if (!TOKEN) { console.error('Set TELEGRAM_BOT_TOKEN in .env'); process.exit(1); }

const bot = new Bot(TOKEN);
// Count people who use the bot (group chatter that is not for the bot is ignored)
bot.use((ctx, next) => {
  const text = ctx.message?.text || ctx.message?.caption || '';
  if (ctx.from && (ctx.message || ctx.callbackQuery) && (ctx.chat?.type === 'private' || ctx.callbackQuery || text.startsWith('/'))) stats.seen(ctx.from);
  return next();
});
bot.command('chatid', (ctx) => ctx.reply(`Chat ID: ${ctx.chat.id}`));
admin.setup(bot);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const html = (extra = {}) => ({ parse_mode: 'HTML', ...extra });

const TAG = '[ENHANCE_PHOTO]';
// The AI decides what the user means, in any language and any wording
const RULE = 'If the user asks for a website or app to do this, you do it yourself instead of naming one. '
  + 'If the user wants you to improve how a photo of theirs looks (better quality, HD, clearer, sharper, less blurry, '
  + 'bigger resolution, fix a bad or dull picture, or any other wording with that meaning, even without the word photo when a photo is attached), '
  + `start your reply with ${TAG}, then one short friendly sentence in the user's language: if a photo is attached say you are doing it now, `
  + 'otherwise say you can do it and ask them to send the photo. Do this even if they have not sent the photo yet. '
  + 'Do not do this when they only ask how to do it, talk about video or audio quality, or ask for a different kind of edit.';

const NEWS_RULE = 'You cannot know current news yourself. If the user wants news, headlines or to know what is happening now, '
  + 'in any language or wording, reply with exactly [NEWS] or, for a specific subject, [NEWS: subject], and nothing else.';

const INSTRUCTION = 'You are a helpful, friendly and professional assistant. ' + PERSONA + ' '
  + 'Always reply in the language the user writes in, including Sinhala and Singlish. '
  + 'Give clear and accurate answers. If you are not sure, say so. '
  + 'Talk like a friendly personal agent: natural, warm and direct. '
  + 'Never invent web addresses. Give only real official addresses that you are sure of. '
  + 'When a link check result is given with a message, trust it and tell the user which links work. '
  + 'Highlight the important parts of every answer: put key words, names, numbers, warnings and the final answer in **bold**. '
  + 'Bold only what matters, never whole paragraphs. For longer answers, give the most important point on its own line starting with "> ". '
  + 'This bot can improve the quality of photos by itself. ' + RULE + ' '
  + NEWS_RULE + ' '
  + TOOL_RULE + ' '
  + 'You cannot remove photo backgrounds. The bot makes a new picture or logo when the user asks, for example "Zeta logo ekak hadanna". Never ask the user to log in. '
  + 'Always do your best to complete what the user asks. '
  + 'When asked for code (website, plugin, script, bot and so on), give the complete working code, not fragments. '
  + 'Put each file in its own fenced code block, with the language and file name on the opening line, for example: ```html index.html';

const NAME = '𝐙 ᴇ ᴛ ᴀ 𝐀 ɪ 🦾';

const LANGUAGE_QUESTION = `👋 <b>ඔයා මාත් එක්ක කතා කරන්න කැමති මොන භාෂාවෙන්ද?</b>


🌍 <b>Which language would you like to chat in?</b>`;

const startTextSi = (name) => `<b>${NAME}</b>
━━━━━━━━━━━━━━━━━━
<b>ආයුබෝවන්, ${esc(name)}.</b> ${emoji('hello')}

මම Zeta Ai. මාව හැදුවේ Isanka අයියා. ඕන දෙයක් මගෙන් අහන්න.

<b>Commands</b>
/ai  –  ප්‍රශ්නයක් අහන්න (groups වල)
/new  –  මුල ඉඳන් පටන් ගන්න
/id  –  ඔයාගේ Telegram ID
/ping  –  Response time
━━━━━━━━━━━━━━━━━━
Message එකක් එවලා පටන් ගන්න.`;

const menu = () => new InlineKeyboard()
  .text('New Chat', 'new').text('Help', 'help').row()
  .text('My ID', 'id').text('Ping', 'ping');

const startText = (name) => `<b>${NAME}</b>
━━━━━━━━━━━━━━━━━━
<b>Welcome, ${esc(name)}.</b> ${emoji('hello')}

I am Zeta Ai, your assistant, made by Isanka ayya. Ask me anything in English, Sinhala or Singlish.

<b>Commands</b>
/ai  –  Ask a question (for groups)
/new  –  Start a new chat
/id  –  Show your Telegram ID
/ping  –  Check response time
━━━━━━━━━━━━━━━━━━
Send a message to begin.`;

const helpText = `<b>How to use ${NAME}</b>

In private chat, just send your question.
In groups, use <code>/ai your question</code>.
Use /new to clear the conversation.

<b>Photo quality</b>
Just ask in your own words. You can send the photo first, afterwards, or reply to one.`;

// The welcome photo is sent as a file upload, because Telegram may fail to fetch the URL itself.
// A welcome.png placed next to index.js is used first. The file_id is cached after the first send.
let photoId = null;
async function welcomePhoto() {
  if (photoId) return photoId;
  for (const local of [path.join(__dirname, 'welcome.png'), path.join(__dirname, 'assets', 'welcome.png')]) {
    if (fs.existsSync(local)) return new InputFile(local);
  }
  const res = await fetch(PHOTO, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Photo download HTTP ${res.status}`);
  return new InputFile(Buffer.from(await res.arrayBuffer()), 'welcome.png');
}

async function home(ctx) {
  const opts = html({ reply_markup: menu() });
  const welcome = languages.get(`${ctx.chat.id}:${ctx.from.id}`) === 'si' ? startTextSi : startText;
  const text = welcome(ctx.from?.first_name || 'friend');
  try {
    const sent = await ctx.replyWithPhoto(await welcomePhoto(), { ...opts, caption: text });
    photoId = sent.photo[sent.photo.length - 1].file_id;
    return sent;
  } catch (e) {
    console.error('Welcome photo failed:', e.message);
    return ctx.reply(text, opts);
  }
}

// ---------- AI chat ----------
const sessions = new SavedMap('sessions'); // one conversation per user in each chat, kept after restarts
const busy = new Set();
const languages = new SavedMap('languages'); // key -> 'si' | 'en', kept after restarts
const asking = new Map(); // key -> the Singlish message waiting for a language choice
const version = new Map(); // key -> goes up on every reset, so a late answer cannot restore old memory
const tx = (ctx) => TEXT[languages.get(`${ctx.chat.id}:${ctx.from.id}`) || 'en'];

function split(text, size = 3500) {
  const parts = [];
  while (text.length > size) {
    let cut = text.lastIndexOf('\n', size);
    if (cut < size / 2) cut = size;
    parts.push(text.slice(0, cut));
    text = text.slice(cut);
  }
  parts.push(text);
  return parts;
}

// Singlish has to be in Sinhala script to be read properly. Nothing else may change.
async function speakable(words) {
  if (/[\u0D80-\u0DFF]/.test(words)) return words;
  try {
    const { text } = await ai({
      message: words,
      instruction: 'If the message is Singlish (Sinhala in English letters), write the same words in Sinhala script. '
        + 'If it is English, return it unchanged. Do not answer, translate or add anything. Output only the text.',
      timeout: 30000,
    });
    const out = text.trim().replace(/^["“]|["”]$/g, '');
    return out.length <= words.length * 2 + 20 ? out : words; // a chatty answer is not used
  } catch {
    return words;
  }
}

async function makeImage(ctx, question, key, reply) {
  const si = languages.get(key) !== 'en';
  const stop = keepAction(ctx, 'upload_photo');
  const isLogo = /logo|ලෝගෝ/i.test(question);
  try {
    let plan = {};
    try {
      const { text } = await ai({
        message: question,
        instruction: 'Reply with only JSON: {"name": the brand name to write on a logo, or "", "keyword": one English word for the logo theme, "prompt": the picture wanted, as a short English image prompt}',
        timeout: 30000,
      });
      plan = JSON.parse(text.match(/\{[\s\S]*\}/)[0]);
    } catch { /* the request itself is used */ }
    const prompt = String(plan.prompt || question).slice(0, 800);
    if (isLogo && !plan.name) return await ctx.reply(si ? 'Logo එකේ ලියන්න ඕන නම මොකක්ද? උදා: "Zeta" කියලා logo එකක් හදන්න' : 'What name should the logo show?', reply);
    if (!isLogo) {
      const out = await images.picture(prompt);
      return await ctx.replyWithDocument(new InputFile(out.buffer, `zeta_image.${out.ext}`), reply);
    }
    const keyword = String(plan.keyword || 'modern').toLowerCase().split(/\s+/)[0];
    const found = await images.logo(String(plan.name), prompt, keyword);
    for (const d of found) {
      const caption = `${d.name}\n${d.link}`;
      await ctx.replyWithPhoto(d.image, { ...reply, caption }).catch(() => ctx.reply(`${caption}\n${d.image}`, reply));
    }
    await ctx.reply(si ? 'මේවා design.com එකේ template previews. පාවිච්චි කරන්න නම් link එකෙන් ගිහින් ඔවුන්ගේ කොන්දේසි අනුව download හෝ මිලදී ගන්න.'
      : 'These are design.com template previews. To use one, open its link and download or buy it under their terms.', reply);
  } catch (e) {
    stats.add('errors');
    console.error('Image error:', e.response?.status || '', e.message);
    await ctx.reply(si ? 'සමාවෙන්න, රූපය හදාගන්න බැරි වුණා. ටිකකින් ආයෙ අහන්න.' : 'Sorry, I could not create the picture. Please try again shortly.', reply).catch(() => {});
  } finally {
    stop();
  }
}

async function answer(ctx, question, key) {
  const reply = { reply_parameters: { message_id: ctx.message.message_id } };
  const typing = () => ctx.replyWithChatAction('typing').catch(() => {});
  typing();
  stats.add('questions');
  const started = version.get(key);
  const stale = () => version.get(key) !== started; // chat was cleared meanwhile
  const timer = setInterval(typing, 4500);
  try {
    const words = sayIntent(question);
    if (words) return await runTool(ctx, { name: 'VOICE', value: await speakable(words) }, { key, reply, lang: languages.get(key) });
    const asked = web.webIntent(question);
    if (asked) return await runWeb(ctx, asked, reply);
    const sent = ctx.codeFile;
    const explain = sent && coder.HOW.test(question);
    const kind = sent ? !explain && 'deepseek' : coder.codeModel(question, lastCode.get(key));
    if (kind) return await writeCode(ctx, question, key, reply, kind, stale);
    const source = sourcePhoto(ctx);
    // A reply to a photo makes the request clear, however it is worded
    if (wantsEnhance(question, Boolean(photoOf(ctx.message.reply_to_message)))) return await startEnhance(ctx, source);
    if (wantsNewImage(question)) return await makeImage(ctx, question, key, reply);
    if (news.isNewsRequest(question)) return await sendNews(ctx, key, reply);
    const attached = ctx.message.reply_to_message;
    const unreadable = !source && (hasFile(ctx.message) || hasFile(attached));
    const note = (source ? '(A photo from the user is attached to this message. You cannot see what is in it.)\n' : '')
      + (unreadable ? '(The user attached audio, video or a file. You cannot hear or open it.)\n' : '');
    const checked = await checkLinks(question); // links the user sent
    const report = checked.length
      ? `(Link check done just now: ${checked.map((c) => `${c.link} ${c.ok ? 'works' : 'does NOT work'}`).join('; ')})\n` : '';
    const instruction = [INSTRUCTION, RULES[languages.get(key)]].filter(Boolean).join(' ');
    const ask = (sessionId) => ai({ message: note + report + question + (explain ? `\nFile ${sent.name}:\n${sent.code}` : ''), instruction, sessionId });
    let result;
    try { result = await ask(sessions.get(key)); }
    catch (e) {
      if (!sessions.has(key)) throw e;
      sessions.delete(key); // old session expired: retry once as a new chat
      result = await ask(null);
    }
    if (stale()) return;
    sessions.set(key, result.sessionId);
    if (result.text.includes(TAG)) return await startEnhance(ctx, source, result.text.replace(TAG, '').trim());
    const wanted = result.text.match(/\[NEWS(?::\s*([^\]]*))?\]/i);
    if (wanted) return await sendNews(ctx, key, reply, wanted[1]?.trim());
    const call = toolCall(result.text);
    if (web.NAMES.includes(call?.name)) return await runWeb(ctx, call, reply);
    if (call?.name === 'CODE') return await writeCode(ctx, question, key, reply, coder.pretty(question) ? 'kimi' : 'claude', stale);
    if (call) return await runTool(ctx, call, { key, reply, lang: languages.get(key) });
    const verified = await verifyLinks(result, question, instruction);
    if (stale()) return;
    sessions.set(key, verified.sessionId);
    const { text: said, files } = extract(verified.text);
    const text = decorate(fixIntro(said, question, languages.get(key)));
    if (text) lastAnswer.set(key, text); // so "read that to me" works
    for (const part of text ? split(text) : []) {
      await ctx.reply(format(part), html(reply))
        .catch(() => ctx.reply(part.replace(/\*\*/g, '').replace(/^> ?/gm, ''), reply));
    }
    for (const f of files) {
      await ctx.replyWithDocument(new InputFile(Buffer.from(f.code, 'utf-8'), f.name), { ...reply, caption: `${f.name} • Zeta Ai` });
    }
  } catch (e) {
    stats.add('errors');
    console.error('AI error:', e.response?.status || '', e.message);
    // If the AI is down, clear photo requests still work through the keyword check
    const source = sourcePhoto(ctx);
    if (wantsEnhance(question, Boolean(source))) return await startEnhance(ctx, source);
    await ctx.reply('Sorry, I could not get a response. Please try again shortly.', reply).catch(() => {});
  } finally {
    clearInterval(timer);
  }
}

const lastCode = new SavedMap('code'); // key -> { files, model, at }: so the user can ask for changes

async function writeCode(ctx, question, key, reply, kind, stale) {
  const before = lastCode.get(key);
  const old = before ? before.files.map((f) => `File ${f.name}:\n${f.code}`).join('\n') : '';
  const si = languages.get(key) !== 'en';
  await ctx.reply(si ? '💻 Code එක හදනවා, විනාඩි කිහිපයක් යන්න පුළුවන්.' : '💻 Writing your code. This can take a few minutes.', reply).catch(() => {});
  // Each model is tried until one sends finished code. A description without code is never accepted.
  let best = null;
  let broken = ''; // code with a syntax error, given back to be fixed
  if (/plugin|ප්ලගින්/i.test(`${question} ${ctx.codeFile?.name || ''}`)) kind = 'claude';
  // The chosen model gets a second try before the others
  const web = kind === 'deepseek' || kind === 'kimi'; // websites stay with these two first
  const rest = web ? [kind === 'kimi' ? 'deepseek' : 'kimi', 'claude'] : ['claude', 'kimi', 'deepseek'];
  for (const name of [kind, kind, ...[...rest, 'chatgpt', 'gemini'].filter((n) => n !== kind)]) {
    let result;
    try {
      result = await ai({
        message: (old ? `Code made earlier (change it only if the request is about it):\n${old}\nRequest: ${question}` : question)
          + (broken ? `\nYour last answer had a syntax error. Fix it and send the whole files again:\n${broken}` : ''),
        instruction: [coder.RULE + (kind === 'kimi' ? coder.STYLE : ''), RULES[languages.get(key)]].filter(Boolean).join(' '),
        sessionId: best ? null : sessions.get(key),
        order: [name],
        maxQuery: 14000,
        wait: 150000, // long code takes a while
        timeout: 180000,
      });
    } catch (e) {
      console.error(`Code by ${name} failed:`, e.message);
      continue;
    }
    if (stale()) return;
    const fixed = coder.repair(result.text);
    const made = { ...extract(fixed), result };
    // The user's own file keeps its name
      const own = ctx.codeFile?.name;
      if (own && made.files.length === 1 && made.files[0].name.split('.').pop() === own.split('.').pop()) made.files[0].name = own;
      made.done = made.files.length > 0 && coder.finished(fixed, made.files) && made.files.every(coder.parses);
    if (made.files.length && (!best || made.done)) best = made;
    else best ||= { files: [] };
    if (made.done) break;
    const bad = made.files.find((f) => !coder.parses(f));
    broken = bad ? `File ${bad.name}:\n${bad.code}`.slice(0, 6000) : '';
    console.error(`Code by ${name}: ${made.files.length ? 'cut off' : 'no code'}, trying the next model`);
  }
  if (stale()) return;
  if (!best?.files.length) {
    stats.add('errors');
    return ctx.reply(si ? 'සමාවෙන්න, code එක හදාගන්න බැරි වුණා. ටිකකින් ආයෙ අහන්න.' : 'Sorry, I could not write the code. Please try again shortly.', reply);
  }
  const { text, files, result, done } = best;
  sessions.set(key, result.sessionId);
  lastCode.set(key, { files, model: kind, at: Date.now() });
  if (!done) await ctx.reply(si ? '⚠️ Code එක මැදින් කැපිලා වගේ. කොටස් වලට බෙදලා අහන්න.' : '⚠️ The code looks cut off. Try asking for it in parts.', reply);
  for (const part of text ? split(text) : []) {
    await ctx.reply(format(part), html(reply)).catch(() => ctx.reply(part, reply));
  }
  for (const f of files) {
    await ctx.replyWithDocument(new InputFile(Buffer.from(f.code, 'utf-8'), f.name),
      { ...reply, caption: `${f.name} • Zeta Ai` });
  }
}

async function runWeb(ctx, { name, value }, reply) {
  const stop = keepAction(ctx, name === 'FB' ? 'upload_video' : 'typing');
  try {
    const out = await web.run(name, value);
    if (out.type === 'text') lastAnswer.set(keyOf(ctx), out.text);
    if (out.type === 'text') return await ctx.reply(out.text, { ...reply, link_preview_options: { is_disabled: true } });
    const file = new InputFile(out.buffer, out.name);
    const options = { ...reply, caption: out.caption };
    // Screenshots and zips go as files: Telegram refuses very tall pictures as photos
    if (out.type === 'photo') await ctx.replyWithPhoto(file, options);
    else if (out.type === 'video') await ctx.replyWithVideo(file, options);
    else await ctx.replyWithDocument(file, options);
  } catch (e) {
    stats.add('errors');
    console.error(`${name} failed:`, e.response?.status || '', e.message);
    await ctx.reply(languages.get(keyOf(ctx)) === 'en' ? 'Sorry, that did not work. Check the address and try again.'
      : 'සමාවෙන්න, ඒක කරන්න බැරි වුණා. Address එක බලලා ආයෙ අහන්න.', reply).catch(() => {});
  } finally {
    stop();
  }
}

function keepAction(ctx, action) {
  const send = () => ctx.replyWithChatAction(action).catch(() => {});
  send();
  const timer = setInterval(send, 4500);
  return () => clearInterval(timer);
}

async function sendNews(ctx, key, reply, subject = '') {
  const lang = languages.get(key) || 'si';
  let list = [];
  try {
    list = await news.latest(lang);
  } catch (e) {
    console.error('News failed:', e.response?.status || '', e.message);
  }
  if (!list.length) {
    return ctx.reply(lang === 'en' ? 'Sorry, I could not load the news right now. Please try again shortly.'
      : 'සමාවෙන්න, දැන් පුවත් ගන්න බැරි වුණා. ටිකකින් ආයෙ අහන්න.', reply);
  }
  if (subject) {
    // The AI only picks numbers; the titles and links still come from the news feed
    const { text } = await ai({
      message: `Subject: ${subject}\nHeadlines:\n${list.map((a, i) => `${i + 1}. ${a.title.slice(0, 100)}`).join('\n')}`,
      instruction: 'Reply with only the numbers of the headlines about the subject, separated by commas, or NONE.',
    }).catch(() => ({ text: '' }));
    const picked = [...new Set(text.match(/\d+/g) || [])].map((n) => list[n - 1]).filter(Boolean);
    if (picked.length) list = picked;
    else {
      await ctx.reply(lang === 'en' ? 'I found nothing on that subject. Here are the latest headlines.'
        : 'ඒ ගැන පුවතක් හම්බුණේ නෑ. මෙන්න අලුත්ම පුවත්.', reply);
    }
  }
  lastAnswer.set(key, list.slice(0, 8).map((a) => a.title).join('. ')); // "read that to me"
  return ctx.reply(news.render(list, lang), html({ ...reply, link_preview_options: { is_disabled: true } }));
}

// Dead links get one retry with the AI, and any that are still dead are removed
async function verifyLinks(result, question, instruction) {
  const known = findLinks(question);
  const dead = async (answer) => (await checkLinks(extract(answer).text)) // code files are left alone
    .filter((c) => !c.ok && !known.includes(c.link)).map((c) => c.link);
  let bad = await dead(result.text);
  if (!bad.length) return result;
  try {
    result = await ai({
      message: `These links in your last answer do not work: ${bad.join(' ')}. Write the answer again using only working official links, or no link.`,
      instruction,
      sessionId: result.sessionId,
    });
    bad = await dead(result.text);
  } catch (e) {
    console.error('Link retry failed:', e.message);
  }
  let { text } = result;
  for (const link of bad.sort((a, b) => b.length - a.length)) text = text.split(link).join('(link not working)');
  return { ...result, text };
}

// Not awaited, so one slow answer does not hold up other users
function chat(ctx, question) {
  const key = `${ctx.chat.id}:${ctx.from.id}`;
  if (busy.has(key)) return ctx.reply('Please wait until I finish your previous question.');
  busy.add(key);
  answer(ctx, question, key).finally(() => busy.delete(key));
}

// ---------- photo quality ----------
const recent = new Map(); // key -> { photo, at }: a photo sent before the request
const waiting = new Map(); // key -> time: asked for quality, photo not sent yet
const enhancing = new Set();
const TTL = 10 * 60 * 1000;
const keyOf = (ctx) => `${ctx.chat.id}:${ctx.from.id}`;
const fresh = (t) => t && Date.now() - t < TTL;
const replyTo = (message) => ({ reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true } });

// A normal photo, or an image sent as a file
function photoOf(m) {
  if (m?.photo?.length) return m.photo[m.photo.length - 1];
  const d = m?.document;
  return d && /^image\/(jpeg|png|webp)$/.test(d.mime_type || '') ? d : null;
}

async function enhanceJob(ctx, photo, source) {
  const action = () => ctx.replyWithChatAction('upload_document').catch(() => {});
  action();
  const timer = setInterval(action, 4500);
  try {
    if ((photo.file_size || 0) > MAX_INPUT) throw new Error('Image too large');
    const file = await ctx.api.getFile(photo.file_id);
    const res = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${file.file_path}`, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`Telegram download HTTP ${res.status}`);
    const out = await upscale(Buffer.from(await res.arrayBuffer()));
    // Sent as a file, because Telegram compresses normal photos and the quality would be lost
    await ctx.replyWithDocument(new InputFile(out.buffer, `zeta_hd.${out.ext}`),
      { ...replyTo(source), ...html({ caption: `${tx(ctx).done} ${emoji('photo')}` }) });
    stats.add('photos');
  } catch (e) {
    stats.add('errors');
    console.error('Enhance error:', String(e.message).replaceAll(TOKEN, '<token>'));
    const msg = e.message === 'Image too large'
      ? tx(ctx).tooBig
      : `${tx(ctx).failed} ${emoji('sorry')}`;
    await ctx.reply(msg, { ...replyTo(source), ...html() }).catch(() => {});
  } finally {
    clearInterval(timer);
  }
}

// Not awaited, like chat()
function enhance(ctx, source, said = '') {
  const key = keyOf(ctx);
  const photo = photoOf(source);
  if (!photo) return ctx.reply('Please send the photo.');
  if (enhancing.has(key)) return ctx.reply(tx(ctx).wait, replyTo(source));
  enhancing.add(key);
  waiting.delete(key);
  ctx.reply(said ? format(said) : `${tx(ctx).working} ${emoji('photo')}`, { ...replyTo(source), ...html() }).catch(() => {});
  enhanceJob(ctx, photo, source).finally(() => enhancing.delete(key));
}

// The photo a text message is about: the one replied to, or one sent a moment ago
function sourcePhoto(ctx) {
  const replied = ctx.message.reply_to_message;
  if (photoOf(replied)) return replied;
  const last = recent.get(keyOf(ctx));
  return last && fresh(last.at) ? last.message : null;
}

async function startEnhance(ctx, source, said = '') {
  if (source) {
    recent.delete(keyOf(ctx));
    return enhance(ctx, source, said);
  }
  waiting.set(keyOf(ctx), Date.now());
  return said ? ctx.reply(format(said), html()) : ctx.reply(`${tx(ctx).sendPhoto} ${emoji('photo')}`, html());
}

// Captions are judged by the AI in a separate one-off chat
async function captionWantsEnhance(caption, extra) {
  try {
    const { text } = await ai({
      message: `(A photo is attached.)\n${caption}`,
      instruction: [`${RULE} In every other case reply with exactly NO.`, extra].filter(Boolean).join(' '),
      timeout: 30000,
    });
    return text.includes(TAG) && (text.replace(TAG, '').trim() || true);
  } catch (e) {
    console.error('Intent check failed:', e.message);
    return wantsEnhance(caption, true);
  }
}

// ---------- voice, audio, video and other files ----------
const hasFile = (m) => Boolean(m && (m.voice || m.audio || m.video || m.document));

// The bot cannot hear or open these, so it says so. A caption is answered as a question.
function onFile(ctx) {
  const raw = (ctx.message.caption || '').trim();
  if (ctx.chat.type !== 'private' && !/^\/ai(@\w+)?\b/i.test(raw)) return;
  const caption = raw.replace(/^\/ai(@\w+)?/i, '').trim();
  const doc = ctx.message.document;
  if (doc && coder.CODE_FILE.test(doc.file_name || '')) {
    return void readCode(ctx, doc, caption).catch((e) => {
      console.error('Code file error:', String(e.message).replaceAll(TOKEN, '<token>'));
      return ctx.reply('Sorry, I could not read that file. Please send it again.').catch(() => {});
    });
  }
  if (caption) return talk(ctx, caption);
  const en = languages.get(keyOf(ctx)) === 'en';
  if (ctx.message.voice || ctx.message.audio) {
    return ctx.reply(en ? 'Sorry, I cannot listen to voice messages yet. Please type it.'
      : 'සමාවෙන්න, මට තාම voice messages අහන්න බැහැ. Type කරලා එවන්න.', replyTo(ctx.message));
  }
  return ctx.reply(en ? 'Sorry, I cannot open this kind of file.' : 'සමාවෙන්න, මේ වගේ file open කරන්න මට බැහැ.', replyTo(ctx.message));
}

async function readCode(ctx, doc, caption) {
  const si = languages.get(keyOf(ctx)) !== 'en';
  if ((doc.file_size || 0) > 60 * 1024) {
    return ctx.reply(si ? 'File එක ලොකු වැඩියි (උපරිම 60 KB). කොටස් වලට බෙදලා එවන්න.' : 'That file is too big (60 KB at most). Please send it in parts.');
  }
  const file = await ctx.api.getFile(doc.file_id);
  const res = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${file.file_path}`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`Telegram download HTTP ${res.status}`);
  const sent = { name: doc.file_name, code: await res.text() };
  lastCode.set(keyOf(ctx), { files: [sent], model: 'claude', at: Date.now() }); // later messages can ask for changes
  if (!caption) return ctx.reply(si ? `📄 ${sent.name} ලැබුණා. මොකක්ද කරන්න ඕන?` : `📄 Got ${sent.name}. What should I do with it?`);
  ctx.codeFile = sent;
  return talk(ctx, caption);
}

// The photo is only remembered, so the user can ask about it afterwards
function remember(ctx) {
  recent.set(keyOf(ctx), { message: ctx.message, at: Date.now() });
}

function onImage(ctx) {
  const key = keyOf(ctx);
  const raw = (ctx.message.caption || '').trim();
  const isPrivate = ctx.chat.type === 'private';
  if (!isPrivate && !/^\/ai(@\w+)?\b/i.test(raw) && !(!raw && fresh(waiting.get(key)))) return;
  const caption = raw.replace(/^\/ai(@\w+)?/i, '').trim();
  if (!caption) return fresh(waiting.get(key)) ? enhance(ctx, ctx.message) : remember(ctx);
  // Not awaited, so the AI check does not hold up other users
  captionWantsEnhance(caption, RULES[languages.get(key)])
    .then((yes) => (yes ? enhance(ctx, ctx.message, typeof yes === 'string' ? yes : '') : (remember(ctx), talk(ctx, caption))))
    .catch((e) => console.error('Photo error:', e.message));
}

// Forget everything about this conversation
function reset(key) {
  version.set(key, (version.get(key) || 0) + 1);
  for (const store of [sessions, languages, asking, recent, waiting, lastAnswer, lastCode]) store.delete(key);
}
const newChat = (ctx) => begin(ctx);
const idText = (ctx) => `<b>Your Telegram ID:</b> <code>${ctx.from.id}</code>`;
async function ping(ctx) {
  const t = Date.now();
  await ctx.api.getMe();
  return ctx.reply(`<b>Response time:</b> ${Date.now() - t} ms`, html());
}

bot.command('start', (ctx) => begin(ctx)); // Start means from the beginning
bot.command('menu', home);
// The user blocked or deleted the bot
bot.on('my_chat_member', (ctx) => {
  if (ctx.myChatMember.new_chat_member.status === 'kicked') reset(`${ctx.chat.id}:${ctx.from.id}`);
});
bot.command('new', newChat);
// Handles the language choice before the message reaches the AI
function talk(ctx, text) {
  const key = keyOf(ctx);
  const choice = chosenLanguage(text);
  if (choice) return setLanguage(ctx, choice);
  const me = sayIntent(text) ? null : identity(text, languages.get(key));
  if (me) return ctx.reply(format(me), html());
  if (!languages.has(key) && !sayIntent(text) && isSinglish(text) && !news.isNewsRequest(text) && !wantsEnhance(text, Boolean(sourcePhoto(ctx)))) {
    asking.set(key, { ctx, text });
    return askLanguage(ctx);
  }
  return chat(ctx, text);
}

function askLanguage(ctx) {
  return ctx.reply(LANGUAGE_QUESTION,
    html({ reply_markup: new InlineKeyboard().text('🇱🇰 සිංහල', 'lang:si').text('🇬🇧 English', 'lang:en') }));
}

// Start and New Chat: forget everything, then ask the language before anything else
function begin(ctx) {
  const key = keyOf(ctx);
  reset(key);
  asking.set(key, { welcome: true });
  return askLanguage(ctx);
}

function setLanguage(ctx, lang) {
  const key = keyOf(ctx);
  languages.set(key, lang);
  const first = asking.get(key);
  asking.delete(key);
  if (first?.welcome) return home(ctx);
  if (first) return chat(first.ctx, first.text); // answer what they said first
  return ctx.reply(`${lang === 'si' ? 'හරි, මම සිංහලෙන් කතා කරන්නම්.' : 'Okay, I will talk in English.'} ${emoji('ok')}`);
}

bot.callbackQuery(['lang:si', 'lang:en'], async (ctx) => {
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup().catch(() => {});
  return setLanguage(ctx, ctx.callbackQuery.data.slice(5));
});
bot.command('ai', async (ctx) => {
  const q = ctx.match.trim();
  if (!q) return ctx.reply(helpText, html());
  return talk(ctx, q);
});
bot.command('id', (ctx) => ctx.reply(idText(ctx), html()));
bot.command('ping', ping);
bot.callbackQuery(['help', 'new', 'id', 'ping'], async (ctx) => {
  await ctx.answerCallbackQuery();
  const d = ctx.callbackQuery.data;
  if (d === 'new') return newChat(ctx);
  if (d === 'ping') return ping(ctx);
  return ctx.reply(d === 'id' ? idText(ctx) : helpText, html());
});
bot.callbackQuery('enhance', async (ctx) => {
  await ctx.answerCallbackQuery();
  const source = ctx.callbackQuery.message?.reply_to_message;
  if (!photoOf(source)) return ctx.reply('Please send the photo again.');
  await ctx.editMessageReplyMarkup().catch(() => {}); // prevent double taps
  recent.delete(keyOf(ctx));
  return enhance(ctx, source);
});
bot.on(['message:photo', 'message:document', 'message:video', 'message:audio', 'message:voice'],
  (ctx) => (photoOf(ctx.message) ? onImage(ctx) : onFile(ctx)));
bot.on('message:text', async (ctx) => {
  if (ctx.chat.type !== 'private' || ctx.message.text.startsWith('/')) return;
  return talk(ctx, ctx.message.text);
});
bot.catch((e) => console.error('Bot error:', e.error?.message || e.message));

async function setup() {
  const tasks = [
    async () => {
      const { first_name: current } = await bot.api.getMe();
      if (current !== NAME) await bot.api.setMyName(NAME);
      console.log(`Bot name set: ${NAME}`);
    },
    () => bot.api.setMyShortDescription('𝑩𝒐𝒕 𝑺𝒕𝒂𝒓𝒕 𝑵𝒐𝒘 ⚡'),
    () => bot.api.setMyDescription('𝑩𝒐𝒕 𝑺𝒕𝒂𝒓𝒕 𝑵𝒐𝒘 ⚡'),
    () => bot.api.setMyCommands(COMMANDS),
    () => admin.menu(bot, COMMANDS),
  ];
  for (const t of tasks) await t().catch((e) => console.error('Setup skipped:', e.message));
}

const COMMANDS = [
      { command: 'start', description: 'Main menu' },
      { command: 'new', description: 'New chat' },
      { command: 'ai', description: 'Ask a question' },
      { command: 'id', description: 'My ID' },
      { command: 'ping', description: 'Response time' },
      { command: 'number', description: 'Share my number' },
];

stats.startWeb();
try { require('./webapp/server').start(); } catch (e) { console.error('Web app failed:', e.message); }
// Saved data is loaded before the first message is handled
db.connect().then(setup).then(() => bot.start({ onStart: (me) => console.log(`Zeta Ai online: @${me.username}`) }))
  .catch((e) => { console.error(e.message); process.exit(1); });
