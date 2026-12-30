/***
  @ Base: https://imglarger.com/
  @ Credit: Indumina
  @ Note: Photo quality upscaler + detects when a user is asking for it.
***/
'use strict';
const axios = require('axios');

const API = 'https://photoai.imglarger.com/api/PhoAi';
// 13 = anime upscaler (original default). Change with UPSCALE_TYPE / UPSCALE_SCALE in .env
const TYPE = Number(process.env.UPSCALE_TYPE || 13);
const SCALE = Number(process.env.UPSCALE_SCALE || 2);
const MAX_INPUT = 10 * 1024 * 1024;
const MAX_OUTPUT = 49 * 1024 * 1024; // Telegram bot upload limit is 50 MB

const HEADERS = {
  accept: 'application/json, text/plain, */*',
  origin: 'https://imglarger.com',
  referer: 'https://imglarger.com/',
  'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function imageExt(b) {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

function findUrl(v) {
  if (typeof v === 'string') return /^https?:\/\//i.test(v) ? v : null;
  if (!v || typeof v !== 'object') return null;
  const first = ['downloadUrls', 'download_urls', 'downloadUrl', 'download_url', 'urls', 'url', 'result', 'output'];
  for (const x of [...first.map((k) => v[k]), ...Object.values(v)]) {
    const url = findUrl(x);
    if (url) return url;
  }
  return null;
}

async function upscale(buffer, { interval = 3000, processTimeout = 180000 } = {}) {
  const ext = imageExt(buffer);
  if (!ext) throw new Error('Unsupported image');
  if (buffer.length > MAX_INPUT) throw new Error('Image too large');

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: ext === 'jpg' ? 'image/jpeg' : `image/${ext}` }), `image.${ext}`);
  form.append('type', String(TYPE));
  if (TYPE === 0 || TYPE === 13) form.append('scaleRadio', String(SCALE));

  const up = await axios.post(`${API}/Upload`, form, { headers: HEADERS, timeout: 120000, maxBodyLength: Infinity });
  const code = up.data?.data?.code || up.data?.code;
  if (!code) throw new Error(`Upload rejected: ${up.data?.msg || up.data?.message || 'no process code'}`);

  const started = Date.now();
  while (Date.now() - started < processTimeout) {
    const res = await axios.post(`${API}/CheckStatus`, { code, type: TYPE },
      { headers: { ...HEADERS, 'content-type': 'application/json' }, timeout: 30000 });
    const data = res.data?.data ?? res.data;
    const status = String(data?.status ?? '').toLowerCase();
    if (['error', 'failed', 'fail'].includes(status)) throw new Error('Processing failed');
    const url = findUrl(data);
    if (url && !['pending', 'processing', 'waiting', 'running'].includes(status)) {
      const file = await axios.get(url, { responseType: 'arraybuffer', timeout: 120000, maxContentLength: MAX_OUTPUT });
      const out = Buffer.from(file.data);
      const outExt = imageExt(out);
      if (!outExt) throw new Error('Result is not an image');
      return { buffer: out, ext: outExt };
    }
    await sleep(interval);
  }
  throw new Error('Processing timed out');
}

// ---------- request detection (English, Singlish, Sinhala) ----------
const PHOTO = /\b(photo|photos|foto|image|img|pic|pics|picture)\b|ෆොටෝ|පින්තූර|ඡායාරූප/i;
const QUALITY = /\b(quality|qulity|qualty|kolity|hd|4k|uhd|enhance|upscale|unblur|sharpen|clear|clarity|pahadili)\b|ක්වොලිටි|කොලිටි|පැහැදිලි/i;
const STRONG = /\b(quality|qulity|qualty|kolity|hd|4k|uhd)\b|ක්වොලිටි|කොලිටි/i;
const ACTION = /\b(karala|karanna|karapan|karannako|krla|krnna|hadala|hadanna|denna|dipan|diyan|make|convert|increase|improve|enhance|upscale|unblur|sharpen|fix|please|pls|plz)\b|කරලා|කරන්න|දෙන්න|හදලා|හදන්න/i;
const QUESTION = /\b(how|what|why|kohomada|kohomd|mokakda|monawada|aei)\b|කොහොමද|මොකක්ද|මොනවද|ඇයි/i;

// hasPhoto: the message is a photo caption, replies to a photo, or follows a recent photo
function wantsEnhance(text, hasPhoto = false) {
  const t = String(text || '').trim();
  if (!t || t.length > 150 || QUESTION.test(t) || !QUALITY.test(t)) return false;
  if (hasPhoto) return true;
  if (!ACTION.test(t)) return false;
  return PHOTO.test(t) || (STRONG.test(t) && t.split(/\s+/).length <= 4);
}

module.exports = { upscale, wantsEnhance, MAX_INPUT };
