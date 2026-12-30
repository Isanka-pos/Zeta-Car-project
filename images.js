'use strict';
// Logo and picture APIs. Only real image bytes are accepted, so a broken file is never sent.
const axios = require('axios');

const KEY = () => (process.env.SUPUN_API_KEY || 'supun_fc3b117826735179bb0b1912fd5a8096').trim();
const BASE = 'https://supunofc.site/api/ai';
const MAX = 10 * 1024 * 1024;

function type(b) {
  if (b?.length < 100) return null;
  if (b.subarray(0, 4).toString('hex') === '89504e47') return 'png';
  if (b.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg';
  // The WEBP header holds the size, which shows bytes damaged on the way
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' && Math.abs(b.readUInt32LE(4) + 8 - b.length) <= 1) return 'webp';
  return null;
}

// The answer may be the image itself, or JSON holding a link, base64 or raw text
async function read(body, depth = 0) {
  if (type(body)) return { buffer: body, ext: type(body) };
  let data;
  try { data = JSON.parse(body.toString('utf8')); } catch { return null; }
  const stack = [data];
  while (stack.length) {
    const v = stack.pop();
    if (v && typeof v === 'object') { stack.push(...Object.values(v)); continue; }
    if (typeof v !== 'string' || v.length < 12) continue;
    if (/^https?:\/\//.test(v) && depth < 1) {
      const got = await axios.get(v, { responseType: 'arraybuffer', timeout: 60000, maxContentLength: MAX }).catch(() => null);
      const out = got && await read(Buffer.from(got.data), depth + 1);
      if (out) return out;
    } else if (v.length > 100) {
      for (const b of [Buffer.from(v.replace(/^data:[^,]+,/, ''), 'base64'), Buffer.from(v, 'latin1')]) {
        if (type(b)) return { buffer: b, ext: type(b) };
      }
    }
  }
  return null;
}

async function make(path, params) {
  const { data } = await axios.get(`${BASE}/${path}`, { params: { ...params, apikey: KEY() }, responseType: 'arraybuffer', timeout: 120000, maxContentLength: MAX });
  const out = await read(Buffer.from(data));
  if (!out) throw new Error(`${path}: no usable image in the answer`);
  return out;
}

// logo-gen returns design.com template previews, not a new drawing. Each comes with its page link.
function designs(data, keyword, count = 4) {
  const all = (data?.result?.assets || []).filter((a) => /^https:\/\/dynamic\.design\.com\//.test(a.imageUrl || ''));
  const matching = all.filter((a) => a.matchedTags?.includes(keyword));
  return (matching.length ? matching : all).slice(0, count).map((a) => ({
    name: String(a.designName || 'Logo').trim(),
    image: a.imageUrl,
    link: a.makerPath?.startsWith('/') ? new URL(a.makerPath, 'https://www.design.com').href : 'https://www.design.com',
  }));
}

async function logo(text, prompt, keywords) {
  const { data } = await axios.get(`${BASE}/logo-gen`, { params: { text, prompt, keywords, apikey: KEY() }, timeout: 120000, maxContentLength: MAX });
  const found = designs(data, keywords);
  if (!found.length) throw new Error('logo-gen: no designs in the answer');
  return found;
}
const picture = (prompt) => make('flux/image', { prompt });

module.exports = { logo, picture, read, designs };
