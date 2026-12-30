'use strict';
// supunofc.site APIs: AI chat (and the voice reader)
const axios = require('axios');

const BASE = (process.env.SUPUN_API_URL || 'https://supunofc.site/api').replace(/\/+$/, '');
// SUPUN_API_KEY in .env replaces the built-in key
const KEY = (process.env.SUPUN_API_KEY || 'supun_fc3b117826735179bb0b1912fd5a8096').trim();
const MAX_AUDIO = 5 * 1024 * 1024;

const ready = () => Boolean(KEY);

async function get(path, params, timeout = 60000, extra = {}) {
  if (!KEY) throw new Error('SUPUN_API_KEY is not set');
  const res = await axios.get(`${BASE}/${path}`,
    { params: { ...params, apikey: KEY }, timeout, headers: { 'User-Agent': 'Mozilla/5.0' }, ...extra });
  if (res.data?.success === false) throw new Error(res.data.message || res.data.error || 'API refused');
  return res;
}

// First string that passes the test, looking at the likely keys first
function find(value, test, keys) {
  if (typeof value === 'string') return test(value) ? value : null;
  if (!value || typeof value !== 'object') return null;
  for (const v of [...keys.map((k) => value[k]), ...Object.values(value)]) {
    const hit = find(v, test, keys);
    if (hit) return hit;
  }
  return null;
}

// model: 'claude' or 'kimi'
async function chatModel(model, prompt, timeout = 30000) {
  const { data } = await get(`ai/${model}`, { prompt }, timeout);
  const text = String(data?.result?.text || '').trim();
  if (!text) throw new Error('Empty answer');
  return text;
}

const download = async (url, timeout) => Buffer.from((await axios.get(url,
  { responseType: 'arraybuffer', timeout, headers: { 'User-Agent': 'Mozilla/5.0' }, maxContentLength: MAX_AUDIO })).data);

// Google's voice accepts short text only, so long text is cut at word ends
function chunks(text, size = 180) {
  const parts = [];
  let rest = text;
  while (rest.length > size) {
    let cut = rest.lastIndexOf(' ', size);
    if (cut < size / 2) cut = size;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

const google = (q, tl) => `https://translate.google.com/translate_tts?${new URLSearchParams({ ie: 'UTF-8', q, tl, client: 'tw-ob' })}`;

async function voice(text) {
  const clean = String(text).replace(/https?:\/\/\S+/g, '').replace(/[*_`#>\[\]]|\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ').trim().slice(0, 3000);
  if (!clean) throw new Error('Nothing to read');
  const lang = /[\u0D80-\u0DFF]/.test(clean) ? 'si' : 'en';
  const out = [];
  // The text goes straight to the reader, so what is heard is exactly what was written
  for (const part of chunks(clean)) out.push(await download(google(part, lang), 30000));
  return Buffer.concat(out);
}

module.exports = { get, ready, chatModel, voice };
