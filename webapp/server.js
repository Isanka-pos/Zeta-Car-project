'use strict';
// Web front door. Runs inside the bot process so AI fallback state and stats stay shared.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const engine = require('../engine');
const web = require('../web');
const news = require('../news');
const images = require('../images');
const coder = require('../coder');
const supun = require('../supun');
const { logoName, cleanValue, isLogoRequest } = require('../logo');
const { wantsNewImage } = require('../intent');
const { PERSONA, identity, fixIntro } = require('../persona');
const { isSinglish, chosenLanguage, RULES } = require('../language');
const { sayIntent } = require('../voice');
const { TOOL_RULE, ROUTER_RULE, toolCall } = require('../tools');
const { checkLinks } = require('../links');
const { SavedMap } = require('../store');

// Keys never contain ":" so the bot's broadcast list ignores web data
const chats = new SavedMap('web_chats');
const hits = new Map();
const langs = new SavedMap('web_lang');
const autopilot = require('../autopilot').create({ chat: (a) => engine.chat(a), store: new SavedMap('web_tasks') });
const PAGE = path.join(__dirname, 'index.html');

const fail = (status, message) => Object.assign(new Error(message), { status });
const file = (b, mime, name) => ({ name, url: `data:${mime};base64,${Buffer.from(b).toString('base64')}` });
const mime = (n) => (/zip$/.test(n) ? 'application/zip' : /mp4$/.test(n) ? 'video/mp4' : `image/${n.split('.').pop().replace('jpg', 'jpeg')}`);

function limit(key, max) {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const list = (hits.get(key) || []).filter((t) => now - t < 60000);
  if (list.length >= max) throw fail(429, 'Too many requests. Wait a minute.');
  hits.set(key, [...list, now]);
}

function body(req) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return reject(fail(415, 'JSON only'));
    const parts = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size <= 1e6) parts.push(c); else parts.length = 0; });
    req.on('end', () => { if (size > 1e6) return reject(fail(413, 'Message too large')); try { resolve(JSON.parse(Buffer.concat(parts)) || {}); } catch { reject(fail(400, 'Bad JSON')); } });
  });
}

function within(ms, job) {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(fail(504, 'This took too long. Please try again.')), Number(process.env.WEB_DEADLINE) || ms); });
  return Promise.race([job, late]).finally(() => clearTimeout(timer));
}

// Tools get the name or description, not the whole request
const COMMAND = /^(mata|mage|mama|oya|machan|bro|plz|pls|please|a|an|the|me|my|i|can|you|create|make|generate|design|draw|need|want|give|ekak|ekk|eka|hada\S*|hadpn|hdla|hdnn|denna|dipan|diyan|karala|karanna|ona|oni|oone|one|puluwan\S*|මට|මගේ|මචන්|එකක්|එක|හදලා|හදන්න|දෙන්න|කරලා|ඕන|පුළුවන්\S*)$/i;
const PICTURE_ONLY = /^(image|photo|foto|picture|pic|of|පින්තූරයක්|රූපයක්|ෆොටෝ)$/i;
const words = (t, extra) => t.split(/[\s,!?]+|\.(?!\w)/).filter((w) => w && !COMMAND.test(w) && !extra.test(w)).join(' ');
const ASK_LOGO = 'Logo eke thiyenna oni nama mokakda? (What name should the logo show?)';
const ASK_IMAGE = 'Mona wage image ekakda oni? (What should the picture show?)';
const WANT = /(logo|image|photo|pic|picture|wallpaper|ලෝගෝ)\S*\s.{0,20}?(ekak|ekk|එකක්).{0,15}?(ona|oni|one|denna|dipan|ඕන|දෙන්න)/i;

const drawLogo = (name, me) => (name ? run('LOGO', name, me) : { text: ASK_LOGO });

function draw(logo, text, me) {
  if (logo) return drawLogo(logoName(text), me);
  const what = words(text, PICTURE_ONLY);
  return what ? run('IMAGE', what, me) : { text: ASK_IMAGE };
}

// The engine picks the model; in agent mode that model also hands jobs to tools
const URL_TOOLS = web.NAMES;

// Used only when no AI can be reached, so clear tool requests still work
function byPattern(text, lang, me) {
  const tool = web.webIntent(text);
  if (tool) return run(tool.name, tool.value, me);
  if (news.isNewsRequest(text)) return run('NEWS', lang, me);
  if (wantsNewImage(text) || (text.length <= 120 && WANT.test(text))) return draw(/logo|ලෝගෝ/i.test(text), text, me);
  return null;
}

function ask(me, text, message, instruction, history, code) {
  const isCode = code && !['DEBUGGING', 'CODING'].includes(engine.classify(text).category);
  return engine.chat({ user: me, text, message, instruction, turns: history, category: isCode ? 'CODING' : undefined,
    timeout: code ? 180000 : 60000, wait: code ? 120000 : 20000, budget: code ? 280000 : 140000 });
}

async function answer(text, mode, history, me) {
  const started = Date.now();
  const done = (r, out) => ({ text: out, meta: `${r.route.name}, ${((Date.now() - started) / 1000).toFixed(1)}s`, route: r.route });
  const choice = chosenLanguage(text);
  if (choice) { langs.set(me, choice); return { text: choice === 'si' ? 'හරි, මින් පස්සේ සිංහලෙන් කතා කරන්නම්.' : 'Sure, I will reply in English.' }; }
  const say = mode === 'agent' && sayIntent(text); // the person's exact words are spoken
  if (say) return run('VOICE', say, me);
  const lang = langs.get(me) || (isSinglish(text) ? 'si' : undefined);
  const known = mode !== 'code' && identity(text, lang);
  if (known) return { text: known.replace(/<[^>]+>/g, '') };
  const rule = RULES[langs.get(me)];
  const write = async () => {
    const r = await ask(me, text, text, [coder.RULE, rule].filter(Boolean).join(' '), history, true);
    return done(r, coder.repair(r.text));
  };
  if (mode === 'code') return write();
  const agent = mode === 'agent';
  // Logos are made directly, so only the name reaches the logo and never the whole sentence
  if (agent && isLogoRequest(text)) return drawLogo(logoName(text), me);
  // The reply to "which name?" is the name itself
  if (agent && history.at(-1)?.[1] === ASK_LOGO && text.length <= 60 && !/[?]|\b(epa|cancel|no|naha)\b|එපා/i.test(text)) return drawLogo(logoName(text), me);
  // No model here can read pictures, so say so instead of letting a text model guess
  if (engine.classify(text).category === 'IMAGE_ANALYSIS') {
    return { text: 'No configured model can read images, so I cannot analyse a picture yet. I can still help if you describe it or paste its text.' };
  }
  const checked = await checkLinks(text);
  const report = checked.length ? `(Link check done just now: ${checked.map((c) => `${c.link} ${c.ok ? 'works' : 'does NOT work'}`).join('; ')})\n` : '';
  let r;
  try {
    const limits = 'You cannot browse the web or see images: say so if the question needs that, and do not invent current facts.';
    r = await ask(me, text, report + text, [PERSONA, agent && ROUTER_RULE, agent && TOOL_RULE, rule, limits].filter(Boolean).join(' '), history);
  } catch (e) {
    const out = agent && e.status !== 422 && byPattern(text, lang || '', me);
    if (out) return out;
    throw e;
  }
  const call = agent && toolCall(r.text);
  if (!call) return done(r, fixIntro(r.text, text, lang));
  if (call.name === 'CODE') return write();
  if (call.name === 'LOGO') return drawLogo(cleanValue(call.value) || logoName(text), me);
  if (call.name === 'NEWS') return run('NEWS', call.value, me);
  if (URL_TOOLS.includes(call.name)) {
    const address = call.value || text;
    return /[a-z0-9-]\.[a-z]{2,}/i.test(address) ? run(call.name, address, me) : { text: 'Which website address or link should I use?' };
  }
  return run(call.name, call.value || (call.name === 'VOICE' ? history.at(-1)?.[1] : '') || '', me);
}

async function run(name, value = '', me = '') {
  const meta = `Tool: ${name}`;
  if (name === 'NEWS') {
    const list = (await news.latest(/en/i.test(value) ? 'en' : 'si')).slice(0, 8);
    if (!list.length) throw new Error('No news');
    return { meta, text: 'Latest news', links: list.map((a) => ({ title: a.title, url: a.link })) };
  }
  if (!value) throw fail(400, 'Type something first');
  if (name === 'IMAGE') {
    return engine.tool(me, 'flux', async () => {
      const r = await images.picture(value);
      return { meta, text: `Picture: ${value}`, files: [file(r.buffer, mime(r.ext), `zeta.${r.ext}`)] };
    });
  }
  if (name === 'LOGO') {
    const word = value.slice(0, 40);
    return engine.tool(me, 'logo', async () => {
      const list = await images.logo(word, `${word} logo`, word.split(' ')[0]);
      return { meta, text: `Logo templates for "${word}" (design.com)`, links: list.map((d) => ({ title: d.name, url: d.link, image: d.image })) };
    });
  }
  if (name === 'VOICE') return { meta, files: [file(await supun.voice(value.slice(0, 500)), 'audio/mpeg', 'zeta.mp3')] };
  if (!web.NAMES.includes(name)) throw fail(400, 'Unknown tool');
  const r = await web.run(name, value);
  return { meta, text: r.text || r.caption, files: r.buffer ? [file(r.buffer, mime(r.name), r.name)] : [] };
}

async function route(req, res) {
  const url = new URL(req.url, 'http://x');
  const send = (data, status = 200, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }); res.end(JSON.stringify(data)); };
  const ip = req.socket.remoteAddress;
  let vid = /(?:^|; )vid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
  if (!vid) {
    vid = crypto.randomBytes(32).toString('hex');
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.setHeader('set-cookie', `vid=${vid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000${secure}`);
  }
  const me = crypto.createHash('sha256').update(vid).digest('hex');
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: blob: https:; media-src data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" });
    return fs.createReadStream(PAGE).pipe(res);
  }
  const data = req.method === 'POST' ? await body(req) : {};
  const route_ = `${req.method} ${url.pathname}`;
  if (route_ === 'GET /api/history') {
    return send([...chats].filter(([, c]) => c.user === me).map(([id, c]) => ({ id, title: c.title, pinned: !!c.pinned, at: c.at, turns: c.turns })).sort((a, b) => b.pinned - a.pinned || b.at - a.at));
  }
  if (route_ === 'GET /api/engine') return send(engine.dashboard(me));
  if (route_ === 'POST /api/engine/prefs') {
    limit(`prefs ${ip}`, 30);
    if (!engine.setPreference(me, data.mode, data.model)) throw fail(400, 'That mode or model is not available');
    return send(engine.dashboard(me));
  }
  if (route_ === 'GET /api/tasks') return send(autopilot.list(me));
  if (route_ === 'POST /api/tasks') {
    limit(`task ${ip}`, data.action === 'start' || data.action === 'retry' ? 5 : 30);
    autopilot.act(me, data);
    return send(autopilot.list(me));
  }
  const chat = chats.get(String(data.id));
  if (chat && chat.user !== me) throw fail(404, 'Chat not found');
  if (route_ === 'POST /api/chat-meta') {
    limit(`meta ${ip}`, 30);
    const own = chats.get(String(data.id));
    if (!own || own.user !== me) return send({ error: 'Chat not found' }, 404);
    const title = String(data.title ?? '').trim().slice(0, 80);
    chats.set(String(data.id), { ...own, title: title || own.title, pinned: typeof data.pinned === 'boolean' ? data.pinned : !!own.pinned });
    return send({});
  }
  if (route_ === 'POST /api/delete') { if (chat) chats.delete(data.id); return send({}); }
  if (route_ !== 'POST /api/chat') throw fail(404, 'Not found');
  limit(`chat ${ip}`, 20);
  const text = String(data.text || '').trim().slice(0, 8000);
  let out;
  if (data.mode === 'chat' || data.mode === 'agent' || data.mode === 'code') {
    if (!text) throw fail(400, 'Type a message');
    out = await within(data.mode === 'code' ? 300000 : 150000, answer(text, data.mode, (chat?.turns || []).slice(-6).map(([u, a]) => [u.slice(0, 600), a.slice(0, 600)]), me));
  } else out = await within(150000, run(String(data.mode), text, me));
  // Read again: the chat may have changed or been deleted while waiting
  const now = chats.get(String(data.id));
  if (chat && !now) return send(out);
  const id = chat ? data.id : crypto.randomUUID();
  const reply = out.text || out.meta;
  // Only text is kept; pictures and files are not stored
  chats.set(id, { ...now, user: me, title: now?.title || chat?.title || text.slice(0, 50) || 'New chat', at: Date.now(), turns: [...(now?.turns || []), [text, reply.slice(0, 20000)]].slice(-50) });
  return send({ ...out, id });
}

function start(port = Number(process.env.WEB_PORT)) {
  if (!port) return console.log('Web app is off. Set WEB_PORT in .env to turn it on.');
  const server = http.createServer((req, res) => route(req, res).catch((e) => {
    if (!e.status) console.error('Web request failed:', e.message);
    if (res.headersSent) return res.end();
    res.writeHead(e.status || 502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: e.status ? e.message : 'The service did not answer. Please try again.', route: e.route }));
  }));
  server.on('error', (e) => console.error('Web app failed:', e.message));
  if (!(process.env.SUPUN_API_KEY || '').trim()) console.warn('SUPUN_API_KEY is empty: Claude, Kimi, DeepSeek, images and logos are off.');
  return server.listen(port, () => console.log(`Web app: http://localhost:${port}`));
}

module.exports = { start };
