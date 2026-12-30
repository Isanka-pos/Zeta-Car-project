'use strict';
// Web front door. Runs inside the bot process so AI fallback state and stats stay shared.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ai } = require('../ai');
const web = require('../web');
const news = require('../news');
const images = require('../images');
const coder = require('../coder');
const supun = require('../supun');
const { upscale } = require('../enhance');
const { wantsNewImage } = require('../intent');
const { PERSONA } = require('../persona');
const { SavedMap } = require('../store');

// Keys never contain ":" so the bot's broadcast list ignores web data
const users = new SavedMap('web_users');
const chats = new SavedMap('web_chats');
const sessions = new Map(); // a restart signs everyone out
const hits = new Map();
const PAGE = path.join(__dirname, 'index.html');
const WEEK = 7 * 864e5;

const fail = (status, message) => Object.assign(new Error(message), { status });
const scrypt = require('util').promisify(crypto.scrypt);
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
    req.on('data', (c) => { size += c.length; if (size <= 8e6) parts.push(c); else parts.length = 0; });
    req.on('end', () => { if (size > 8e6) return reject(fail(413, 'File too large (5 MB max)')); try { resolve(JSON.parse(Buffer.concat(parts)) || {}); } catch { reject(fail(400, 'Bad JSON')); } });
  });
}

function within(ms, job) {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(fail(504, 'This took too long. Please try again.')), Number(process.env.WEB_DEADLINE) || ms); });
  return Promise.race([job, late]).finally(() => clearTimeout(timer));
}

async function answer(text, mode, history) {
  const started = Date.now();
  if (mode === 'agent') {
    const tool = web.webIntent(text);
    if (tool) return run(tool.name, tool.value);
    if (news.isNewsRequest(text)) return run('NEWS');
    if (wantsNewImage(text)) return run(/logo|ලෝගෝ/i.test(text) ? 'LOGO' : 'IMAGE', text);
    if (coder.codeModel(text)) mode = 'code';
  }
  const sessionId = Buffer.from(JSON.stringify({ history })).toString('base64');
  const code = mode === 'code';
  const r = await ai({ message: text, sessionId, instruction: code ? coder.RULE : PERSONA, timeout: code ? 180000 : 60000, wait: code ? 120000 : 30000 });
  return { text: code ? coder.repair(r.text) : r.text, meta: `${r.model}, ${((Date.now() - started) / 1000).toFixed(1)}s` };
}

async function run(name, value = '') {
  const meta = `Tool: ${name}`;
  if (name === 'NEWS') {
    const list = (await news.latest(/en/i.test(value) ? 'en' : 'si')).slice(0, 8);
    if (!list.length) throw new Error('No news');
    return { meta, text: 'Latest news', links: list.map((a) => ({ title: a.title, url: a.link })) };
  }
  if (!value) throw fail(400, 'Type something first');
  if (name === 'IMAGE') { const r = await images.picture(value); return { meta, files: [file(r.buffer, mime(r.ext), `zeta.${r.ext}`)] }; }
  if (name === 'LOGO') {
    const word = value.slice(0, 40);
    const list = await images.logo(word, value, word.split(' ')[0]);
    return { meta, text: 'Design.com templates', links: list.map((d) => ({ title: d.name, url: d.link, image: d.image })) };
  }
  if (name === 'VOICE') return { meta, files: [file(await supun.voice(value.slice(0, 500)), 'audio/mpeg', 'zeta.mp3')] };
  if (!web.NAMES.includes(name)) throw fail(400, 'Unknown tool');
  const r = await web.run(name, value);
  return { meta, text: r.text || r.caption, files: r.buffer ? [file(r.buffer, mime(r.name), r.name)] : [] };
}

async function route(req, res) {
  const url = new URL(req.url, 'http://x');
  const send = (data, status = 200, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }); res.end(JSON.stringify(data)); };
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff' });
    return fs.createReadStream(PAGE).pipe(res);
  }
  const ip = req.socket.remoteAddress;
  const token = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
  const s = sessions.get(token);
  const me = s && s.until > Date.now() ? s.user : null;
  const data = req.method === 'POST' ? await body(req) : {};
  const route_ = `${req.method} ${url.pathname}`;

  if (route_ === 'POST /api/auth') {
    limit(`auth ${ip}`, 8);
    const name = String(data.name || '').toLowerCase();
    const password = String(data.password || '');
    if (!/^[a-z0-9_]{3,24}$/.test(name) || password.length < 8 || password.length > 100) throw fail(400, 'Username: 3-24 letters or numbers. Password: 8+ characters.');
    let u = users.get(name);
    if (data.register) {
      if (u) throw fail(409, 'Username is taken');
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = (await scrypt(password, salt, 64)).toString('hex');
      if (users.has(name)) throw fail(409, 'Username is taken');
      users.set(name, (u = { salt, hash }));
    } else if (!u || !crypto.timingSafeEqual(Buffer.from(u.hash, 'hex'), await scrypt(password, u.salt, 64))) throw fail(401, 'Wrong username or password');
    const sid = crypto.randomBytes(32).toString('hex');
    for (const [k, v] of sessions) if (v.until < Date.now()) sessions.delete(k);
    sessions.set(sid, { user: name, until: Date.now() + WEEK });
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    return send({ name }, 200, { 'set-cookie': `sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${WEEK / 1000}${secure}` });
  }
  if (!me) throw fail(401, 'Sign in first');
  if (route_ === 'POST /api/logout') { sessions.delete(token); return send({}); }
  if (route_ === 'GET /api/history') {
    return send([...chats].filter(([, c]) => c.user === me).map(([id, c]) => ({ id, title: c.title, at: c.at, turns: c.turns })).sort((a, b) => b.at - a.at));
  }
  const chat = chats.get(String(data.id));
  if (chat && chat.user !== me) throw fail(404, 'Chat not found');
  if (route_ === 'POST /api/delete') { if (chat) chats.delete(data.id); return send({}); }
  if (route_ !== 'POST /api/chat') throw fail(404, 'Not found');
  limit(`chat ${me}`, 20);
  const text = String(data.text || '').trim().slice(0, 8000);
  let out;
  if (data.image) {
    const r = await upscale(Buffer.from(String(data.image).split(',')[1] || '', 'base64'));
    return send({ meta: 'Tool: ENHANCE', files: [file(r.buffer, mime(r.ext), `enhanced.${r.ext}`)] });
  }
  if (data.mode === 'chat' || data.mode === 'agent' || data.mode === 'code') {
    if (!text) throw fail(400, 'Type a message');
    out = await within(data.mode === 'code' ? 300000 : 150000, answer(text, data.mode, (chat?.turns || []).slice(-6).map(([u, a]) => [u.slice(0, 600), a.slice(0, 600)])));
  } else out = await within(150000, run(String(data.mode), text));
  // Read again: the chat may have changed or been deleted while waiting
  const now = chats.get(String(data.id));
  if (chat && !now) return send(out);
  const id = chat ? data.id : crypto.randomUUID();
  const reply = out.text || out.meta;
  // Only text is kept; pictures and files are not stored
  chats.set(id, { user: me, title: chat?.title || text.slice(0, 50) || data.mode, at: Date.now(), turns: [...(now?.turns || []), [text, reply.slice(0, 20000)]].slice(-50) });
  return send({ ...out, id });
}

function start(port = Number(process.env.WEB_PORT)) {
  if (!port) return console.log('Web app is off. Set WEB_PORT in .env to turn it on.');
  const server = http.createServer((req, res) => route(req, res).catch((e) => {
    if (!e.status) console.error('Web request failed:', e.message);
    if (res.headersSent) return res.end();
    res.writeHead(e.status || 502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: e.status ? e.message : 'The service did not answer. Please try again.' }));
  }));
  server.on('error', (e) => console.error('Web app failed:', e.message));
  return server.listen(port, () => console.log(`Web app: http://localhost:${port}`));
}

module.exports = { start };
