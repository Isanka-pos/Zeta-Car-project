'use strict';
// Daily user counts, saved to data/stats.json, plus a password protected web page
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const mongo = require('./db');

const FILE = process.env.STATS_FILE || path.join(__dirname, 'data', 'stats.json');
let db = { users: {}, days: {} }; // users: id -> first seen day
try {
  db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
} catch (e) {
  if (e.code !== 'ENOENT') {
    console.error('Stats file unreadable, starting fresh:', e.message);
    try { fs.renameSync(FILE, `${FILE}.bad`); } catch { /* keep going */ }
  }
}

const today = (offset = 0) => new Date(Date.now() - offset * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
const day = (d = today()) => (db.days[d] ||= { users: {}, new: 0, questions: 0, photos: 0, errors: 0 });

mongo.onConnect(async (database) => {
  const saved = await database.collection('stats').findOne({ _id: 'all' });
  if (saved) db = saved.data;
  else await database.collection('stats').replaceOne({ _id: 'all' }, { data: db }, { upsert: true });
});

function save() {
  mongo.write((database) => database.collection('stats').replaceOne({ _id: 'all' }, { data: db }, { upsert: true }));
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(db));
    fs.renameSync(`${FILE}.tmp`, FILE);
  } catch (e) {
    console.error('Stats save failed:', e.message);
  }
}

function seen(from) {
  const d = day();
  const { id } = from;
  if (!db.users[id]) { db.users[id] = today(); d.new++; }
  d.users[id] = 1;
  d.visits = (d.visits || 0) + 1;
  db.visits = (db.visits || 0) + 1;
  db.info ||= {};
  db.info[id] = { ...db.info[id], name: [from.first_name, from.last_name].filter(Boolean).join(' '), username: from.username || '', last: today(), visits: (db.info[id]?.visits || 0) + 1 };
  save();
}

// Success and failure counts for each AI model
function model(name, ok) {
  db.ai ||= {};
  const m = (db.ai[name] ||= { ok: 0, fail: 0 });
  m[ok ? 'ok' : 'fail']++;
  save();
}

// Extra details about one user: name, username, phone
function detail(id, data) {
  db.info ||= {};
  db.info[id] = { ...db.info[id], ...data };
  save();
}

const users = () => Object.entries(db.users).map(([id, first]) => ({ id: Number(id), first, ...db.info?.[id] }))
  .sort((a, b) => String(b.last || b.first).localeCompare(String(a.last || a.first)));
const ai = () => db.ai || {};

function add(field) {
  day()[field]++;
  save();
}

function summary() {
  const read = (d) => {
    const x = db.days[d] || {};
    return { date: d, users: Object.keys(x.users || {}).length, new: x.new || 0, visits: x.visits || 0, questions: x.questions || 0, photos: x.photos || 0, errors: x.errors || 0 };
  };
  return { visits: db.visits || 0, total: Object.keys(db.users).length, week: [0, 1, 2, 3, 4, 5, 6].map((i) => read(today(i))) };
}

function page() {
  const { total, week } = summary();
  const now = week[0];
  const max = Math.max(1, ...week.map((d) => d.users));
  const card = (label, value) => `<div class="card"><span>${label}</span><b>${value}</b></div>`;
  const rows = week.map((d) => `<tr><td>${d.date}</td><td class="bar"><i style="width:${Math.round((d.users / max) * 100)}%"></i></td>
<td>${d.users}</td><td>${d.new}</td><td>${d.questions}</td><td>${d.photos}</td><td>${d.errors}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="30">
<title>Zeta Ai Stats</title><style>
body{margin:0;padding:16px;font-family:system-ui,sans-serif;background:#0f1220;color:#eef}
main{max-width:720px;margin:auto}h1{font-size:22px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
.card{background:#1a1f36;border-radius:12px;padding:14px}.card span{color:#9aa3c7;font-size:13px}.card b{display:block;font-size:30px}
.box{overflow-x:auto;background:#1a1f36;border-radius:12px;margin-top:16px}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:8px;text-align:right;white-space:nowrap}td:first-child,th:first-child{text-align:left}
.bar{width:35%;min-width:60px}.bar i{display:block;height:10px;background:#5b8cff;border-radius:5px}
</style></head><body><main><h1>𝐙 ᴇ ᴛ ᴀ 𝐀 ɪ 🦾 Stats</h1>
<div class="cards">${card('Users today', now.users)}${card('New today', now.new)}${card('All users', total)}
${card('Questions today', now.questions)}${card('Photos today', now.photos)}${card('Errors today', now.errors)}</div>
<div class="box"><table><tr><th>Date</th><th></th><th>Users</th><th>New</th><th>Questions</th><th>Photos</th><th>Errors</th></tr>${rows}</table></div>
</main></body></html>`;
}

function startWeb() {
  const key = (process.env.STATS_KEY || '').trim();
  if (!key) return console.log('Stats page is off. Set STATS_KEY in .env to turn it on.');
  const port = Number(process.env.PORT || 3000);
  const hash = (s) => crypto.createHash('sha256').update(s).digest();
  const server = http.createServer((req, res) => {
    const [type, value = ''] = String(req.headers.authorization || '').split(' ');
    const given = Buffer.from(value, 'base64').toString().split(':').slice(1).join(':');
    if (type !== 'Basic' || !crypto.timingSafeEqual(hash(given), hash(key))) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Stats"' });
      return res.end('Password required');
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(page());
  });
  server.on('error', (e) => console.error('Stats page failed:', e.message)); // the bot keeps running
  return server.listen(port, () => console.log(`Stats page: http://localhost:${port}`));
}

module.exports = { seen, add, model, users, detail, ai, summary, startWeb };
