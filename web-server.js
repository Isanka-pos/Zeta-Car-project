'use strict';
// Zeta AI website. It uses the same AI and tool modules as the Telegram bot: npm run web
process.env.STATS_FILE ||= require('path').join(__dirname, 'data', 'web-stats.json');
require('dotenv').config();
const http = require('http');
const fs = require('fs');
const path = require('path');
const { ai } = require('./ai');
const coder = require('./coder');
const { extract } = require('./format');
const web = require('./web');
const news = require('./news');
const images = require('./images');
const supun = require('./supun');
const { upscale } = require('./enhance');
const { sayIntent } = require('./voice');
const { wantsNewImage } = require('./intent');
const { PERSONA, identity, fixIntro } = require('./persona');

const MIME = { html: 'text/html; charset=utf-8', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', mp3: 'audio/mpeg', mp4: 'video/mp4', zip: 'application/zip' };
const file = (name, buffer) => ({ name, mime: MIME[name.split('.').pop()] || 'application/octet-stream', data: buffer.toString('base64') });

async function speakable(words) {
  if (/[\u0D80-\u0DFF]/.test(words)) return words;
  const { text } = await ai({ message: words, instruction: 'If this is Singlish, write the same words in Sinhala script. If English, return it unchanged. Output only the text.' })
    .catch(() => ({ text: words }));
  return text.length <= words.length * 2 + 20 ? text : words;
}

async function writeCode(text, last, sent) {
  const kind = sent ? (/plugin/i.test(`${text} ${sent.name}`) ? 'claude' : 'deepseek') : coder.codeModel(text, last);
  const old = (sent ? [sent] : last?.files || []).map((f) => `File ${f.name}:\n${f.code}`).join('\n\n').slice(0, 60000);
  let best;
  for (const name of [kind, kind, ...['claude', 'kimi', 'deepseek', 'chatgpt', 'gemini'].filter((n) => n !== kind)]) {
    try {
      const r = await ai({ message: old ? `${old}\n\nRequest: ${text}` : text, instruction: coder.RULE + coder.STYLE, order: [name], timeout: 150000, wait: 150000, maxQuery: 60000 });
      const fixed = coder.repair(r.text);
      const made = extract(fixed);
      if (!made.files.length) continue;
      best = made;
      if (coder.finished(fixed, made.files) && made.files.every(coder.parses)) return made;
    } catch (e) { console.error(`${name}:`, e.message); }
  }
  if (!best) throw new Error('no code');
  return { ...best, text: `⚠️ Code එක සම්පූර්ණ නැති වෙන්න හෝ error තියෙන්න පුළුවන්.\n${best.text}` };
}

async function reply({ text = '', sid = null, last, sent, image }) {
  text = String(text).slice(0, 8000).trim();
  if (image) return { files: [file('zeta_hd.jpg', [await upscale(Buffer.from(image, 'base64'))].map((r) => r.buffer && !Buffer.isBuffer(r) ? r.buffer : r)[0])] };
  const words = sayIntent(text);
  if (words) return { files: [file('zeta.mp3', await supun.voice(await speakable(words)))] };
  const me = !sent && identity(text);
  if (me) return { text: me };
  const tool = !sent && web.webIntent(text);
  if (tool) {
    const out = await web.run(tool.name, tool.value);
    return out.type === 'text' ? { text: out.text } : { text: out.caption, files: [file(out.name, out.buffer)] };
  }
  if (!sent && wantsNewImage(text)) {
    if (!/logo|ලෝගෝ/i.test(text)) {
      const out = await images.picture(text);
      return { files: [file(`zeta_image.${out.ext}`, out.buffer)] };
    }
    const name = text.match(/["“']([^"”']{1,40})["”']/)?.[1] || text.split(/\s+(?:logo|ලෝගෝ)/i)[0].slice(0, 40) || 'Zeta';
    const found = await images.logo(name, text, /anime/i.test(text) ? 'anime' : 'modern');
    return { text: `design.com template previews (පාවිච්චියට ඔවුන්ගේ කොන්දේසි අදාළයි):\n${found.map((d) => `${d.name}: ${d.link}`).join('\n')}`, previews: found.map((d) => d.image) };
  }
  if (!sent && news.isNewsRequest(text)) {
    const list = await news.latest(/[\u0D80-\u0DFF]/.test(text) ? 'si' : 'en');
    return { text: list.slice(0, 8).map((n) => `• ${n.title}\n${n.link || ''}`).join('\n\n') || 'පුවත් ලබාගන්න බැරි වුණා.' };
  }
  if (sent ? !coder.HOW.test(text) : coder.codeModel(text, last)) {
    const made = await writeCode(text, last, sent);
    return { text: made.text, code: made.files };
  }
  const r = await ai({ message: sent ? `${text}\n\nFile ${sent.name}:\n${sent.code}` : text, instruction: PERSONA, sessionId: sid });
  return { text: fixIntro(r.text, text), sid: r.sessionId };
}

// 20 requests a minute for each visitor, so nobody can use up the API key
const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();
const page = { '/': ['index.html', MIME.html], '/logo.webp': ['logo.webp', MIME.webp] };

const server = http.createServer(async (req, res) => {
  const send = (code, type, body, cache = 'no-store') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' }); res.end(body); };
  const json = (code, data) => send(code, 'application/json', JSON.stringify(data));
  const hit = page[req.url.split('?')[0]];
  if (req.method === 'GET' && hit) return send(200, hit[1], fs.readFileSync(path.join(__dirname, 'public', hit[0])), hit[0] === 'logo.webp' ? 'max-age=604800' : 'no-cache');
  if (req.method !== 'POST' || req.url !== '/api/chat') return send(404, 'text/plain', 'Not found');
  if (!String(req.headers['content-type']).startsWith('application/json')) return json(415, { error: 'JSON only' });
  const ip = (process.env.TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;
  hits.set(ip, (hits.get(ip) || 0) + 1);
  if (hits.get(ip) > 20) return json(429, { error: 'ටිකක් ඉඳලා ආයෙ උත්සාහ කරන්න.' });
  try {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      if ((size += c.length) > 8e6) return json(413, { error: 'File එක ලොකු වැඩියි.' });
      chunks.push(c);
    }
    json(200, await reply(JSON.parse(Buffer.concat(chunks))));
  } catch (e) {
    console.error('Web error:', e.message);
    json(500, { error: 'සමාවෙන්න, ඒක කරන්න බැරි වුණා. ආයෙ උත්සාහ කරන්න.' });
  }
});
server.listen(Number(process.env.WEB_PORT) || 3000, () => console.log(`Zeta AI web on port ${server.address().port}`));
