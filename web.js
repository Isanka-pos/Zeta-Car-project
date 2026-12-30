'use strict';
// Link tools (website, DNS, screenshot, downloads, YouTube, WhatsApp channel), from ordinary messages
const axios = require('axios');
const supun = require('./supun');

const API = (process.env.HASHUZZ_API_URL || 'https://hashuzz-apis.vercel.app/api').replace(/\/+$/, '');
const MAX = 49 * 1024 * 1024; // Telegram bot upload limit is 50 MB

const HOW = /\b(how|kohomada|kohomd)\b|කොහොමද/i;
const CODE = /\b(code|plugin|script|bot)\b|කෝඩ්/i;
const SHOT = /screen ?shot|\bss\b|ස්ක්‍රීන්/i;
const DNS = /\bdns\b/i;
const CHECK = /\b(check|status|up|down|online|offline|wada|weda|wadada|wedada|balanna|balapan|balla)\b|වැඩ|බලන්න/i;
const GET = /\b(download|dl|video|save|denna|dapan|dipan|ganna|ewanna)\b|බාගත|වීඩියෝ|දෙන්න|එවන්න/i;
const THUMB = /thumb|තම්බ්/i;
const COPYRIGHT = /copy ?right|කොපිරයිට්/i;
const MONEY = /moneti[sz]|monitiz|monetiz|\bsalli\b|මොනිටයිස්|සල්ලි/i;
const CHANNEL = /\b(channel|rss)\b|චැනල්/i;
const SUB = /sub[ -]?domain|subdimain|සබ්ඩොමේන්/i;
const CLONE = /\b(clone|copy|zip|source)\b|ක්ලෝන්|කොපි/i;
const FILES = /\.(html?|css|js|ts|json|py|java|php|txt|md|jpe?g|png|gif|webp|mp[34]|pdf|zip|apk|jar)$/i;
// Copies of sign-in and payment pages are used to steal accounts, so these are never cloned
const SENSITIVE = /bank|paypal|payhere|binance|wallet|login|log-?in|sign-?in|account|verify|secure|\b(facebook|instagram|google|gmail|whatsapp|telegram|microsoft|apple|netflix)\.|\b(boc|hnb|sampath|combank|peoplesbank|ezcash|genie|frimi)\b/i;

// The first web address or domain name in the text
function target(text) {
  const found = String(text).match(/https?:\/\/[^\s<>"'`]+|(?<![@\w.-])(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"'`]*)?/gi) || [];
  const hit = found.map((u) => u.replace(/[.,;:!?)]+$/, '')).find((u) => /^https?:/i.test(u) || !FILES.test(u));
  return hit || null;
}

const fullUrl = (v) => {
  const t = target(v);
  if (!t) throw new Error('No web address');
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
};

function site(value) {
  try {
    const u = new URL(fullUrl(value));
    const host = u.hostname.replace(/^(www|m|web)\./, '');
    if (host === 'fb.watch' || host === 'facebook.com') return /^\/(share|watch|reel|videos|story)|\/videos\/|^\/[\w-]{8,}\/?$/.test(u.pathname) || host === 'fb.watch' ? 'facebook' : 'other';
    if (host === 'youtu.be' || host === 'youtube.com') return 'youtube';
    if (host === 'whatsapp.com' && u.pathname.startsWith('/channel/')) return 'wachannel';
    return 'other';
  } catch {
    return 'other';
  }
}

// Returns { name, value } for a clear request, or null
function webIntent(text) {
  const t = String(text).trim();
  const value = target(t);
  if (!value || t.length > 300 || HOW.test(t) || CODE.test(t.replace(value, ' '))) return null;
  const rest = t.replace(value, ' ').trim();
  const kind = site(value);
  const found = (name) => ({ name, value });
  if (SHOT.test(rest)) return found('SCREENSHOT');
  if (SUB.test(rest)) return found('SUBDOMAIN');
  if (DNS.test(rest)) return found('DNS');
  if (kind === 'facebook' && (!rest || GET.test(rest))) return found('FB');
  if (kind === 'wachannel') return found('WACHANNEL');
  if (kind === 'youtube') {
    if (THUMB.test(rest)) return found('YTTHUMB');
    if (COPYRIGHT.test(rest)) return found('YTCOPY');
    if (MONEY.test(rest)) return found('YTMONEY');
    if (CHANNEL.test(rest)) return found('YTCHANNEL');
  }
  if (kind === 'other' && CLONE.test(rest)) return found('CLONE');
  return CHECK.test(rest) ? found('SITECHECK') : null;
}

async function hashuzz(path, params) {
  const { data } = await axios.get(`${API}/${path}`, { params, timeout: 60000 });
  if (!data || data.status === false || data.result?.status === false) throw new Error(data?.message || data?.error || 'API refused');
  return data.result ?? data;
}

async function supunofc(path, params) {
  const { data } = await supun.get(path, params, 90000);
  if (!data?.result || data.result.success === false || data.result.status === false) throw new Error('API refused');
  return data.result;
}

async function download(url) {
  const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 120000, maxContentLength: MAX });
  return Buffer.from(res.data);
}

function imageExt(b) {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

// The DNS answer's shape is not fixed, so every field is listed
function lines(v, label = '') {
  if (v == null || v === '') return [];
  if (typeof v !== 'object') return [label ? `${label}: ${v}` : String(v)];
  return Object.entries(v).flatMap(([k, x]) => lines(x, Array.isArray(v) ? label : [label, k].filter(Boolean).join(' ')));
}

function findImage(v) {
  if (typeof v === 'string') return /^(https?:\/\/|data:image\/)/i.test(v) ? v : null;
  if (!v || typeof v !== 'object') return null;
  for (const x of [...['image', 'screenshot', 'output', 'download', 'download_url', 'result'].map((k) => v[k]), ...Object.values(v)]) {
    const hit = findImage(x);
    if (hit) return hit;
  }
  return null;
}

// The API may send the picture itself, or JSON with a link or base64 data
async function screenshot(input) {
  const res = await axios.get(`${API}/screenshot`, { params: { url: input }, responseType: 'arraybuffer', timeout: 120000, maxContentLength: MAX });
  let out = Buffer.from(res.data);
  if (!imageExt(out)) {
    const data = JSON.parse(out.toString());
    if (data.status === false) throw new Error(data.message || 'API refused');
    const body = data.result ?? data;
    const source = findImage(typeof body === 'object' ? Object.fromEntries(Object.entries(body).filter(([, v]) => v !== input)) : body);
    if (!source) throw new Error('No image in the answer');
    out = source.startsWith('data:') ? Buffer.from(source.slice(source.indexOf(',') + 1), 'base64') : await download(source);
  }
  if (!imageExt(out)) throw new Error('Result is not an image');
  return { buffer: out, name: `screenshot.${imageExt(out)}` };
}

const text = (value) => ({ type: 'text', text: value.slice(0, 3900) });
const yes = (v) => (v ? '✅ Yes' : '❌ No');

// A file too big for Telegram, or one that cannot be fetched, is given as its link
async function media(type, url, name, caption) {
  try {
    return { type, buffer: await download(url), name, caption };
  } catch (e) {
    console.error('Download failed, sending the link:', e.message);
    return text(`${caption}\n🔗 ${url}`);
  }
}

const TOOLS = {
  async SITECHECK(url) {
    const r = await hashuzz('website-check', { url });
    if (typeof r.up !== 'boolean') throw new Error('Unexpected answer');
    return text([r.up ? '✅ Site is UP' : '❌ Site is DOWN', r.url, r.status && `Status: ${r.status}`,
      r.ms != null && `Time: ${r.ms} ms`, r.ip && `IP: ${r.ip}`].filter(Boolean).join('\n'));
  },
  async DNS(url) {
    const domain = new URL(url).hostname;
    const out = lines(await hashuzz('dns', { domain }));
    if (!out.length) throw new Error('No records');
    return text(`🌐 DNS: ${domain}\n${out.join('\n')}`);
  },
  async SCREENSHOT(url) {
    return { type: 'file', caption: 'Zeta Ai', ...(await screenshot(url)) };
  },
  async FB(url) {
    const r = await hashuzz('facebook', { url });
    const video = r.hd || r.sd || r.downloads?.[0]?.url;
    if (!video) throw new Error('No video');
    return media('video', video, 'facebook.mp4', String(r.title || 'Facebook video').slice(0, 200));
  },
  async WACHANNEL(url) {
    const r = await supunofc('stalker/wa/channel', { url });
    const info = [`📢 ${r.name}`, r.verified && '✔️ Verified', r.followersText && `👥 ${r.followersText}`,
      r.description, r.url].filter(Boolean).join('\n\n');
    if (!r.image) return text(info);
    try {
      return { type: 'photo', buffer: await download(r.image), name: 'channel.jpg', caption: info.slice(0, 1000) };
    } catch {
      return text(info);
    }
  },
  async YTTHUMB(url) {
    const r = await supunofc('img_tool/imagetools/yt-thumb', { url });
    for (const t of r.thumbnails || []) { // largest first, and not every video has the largest
      try {
        return { type: 'photo', buffer: await download(t.url), name: 'thumbnail.jpg', caption: 'Zeta Ai' };
      } catch { /* try the next size */ }
    }
    throw new Error('No thumbnail');
  },
  async YTCOPY(url) {
    const r = await supunofc('other/yt-copyright-checker', { url });
    return text([`🎬 ${r.title}`, `License: ${r.license}`, `Reuse allowed: ${yes(r.isReuseAllowed)}`,
      `Music claim found: ${yes(r.musicClaim)}`, 'This is only a quick check. No music claim does not mean you may reuse the video.'].join('\n'));
  },
  async YTMONEY(url) {
    const r = await supunofc('other/yt-monetization-checker', { url });
    return text([`📺 ${r.channelName}`, `Monetized: ${yes(r.isMonetized)}`, `Memberships: ${yes(r.hasMemberships)}`,
      'This is an estimate from public data.'].join('\n'));
  },
  async YTCHANNEL(url) {
    const r = await supunofc('other/yt-channel-finder', { url });
    const rss = String(r.rssFeed || '');
    // The API has returned "channel_id=undefined", which is a dead link
    return text([`📺 ${r.channelName}`, r.channelId && `ID: ${r.channelId}`,
      rss && !rss.includes('undefined') && `RSS: ${rss}`, url].filter(Boolean).join('\n'));
  },
  async SUBDOMAIN(url) {
    const domain = new URL(url).hostname.replace(/^www\./, '');
    const r = await supunofc('other/subdimain-finder', { domain });
    const list = r.subdomains || [];
    return text(`🔎 ${domain}: ${list.length} found\n${list.slice(0, 100).join('\n')}`);
  },
  async CLONE(url) {
    const { hostname, pathname } = new URL(url);
    if (SENSITIVE.test(`${hostname}${pathname}`)) {
      return text('Sign-in, bank and payment sites are not copied, because such copies are used to steal accounts.');
    }
    const r = await supunofc('convert/web/clone', { url });
    if (!r.downloadUrl) throw new Error('No download link');
    return media('file', r.downloadUrl, `${hostname.replace(/[^\w.-]/g, '')}.zip`,
      `${r.copiedFiles ?? ''} files (front-end only)`.trim());
  },
};

const NAMES = Object.keys(TOOLS);
const run = (name, value) => TOOLS[name](fullUrl(value));

module.exports = { webIntent, run, NAMES };
