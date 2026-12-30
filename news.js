'use strict';
// Latest headlines, laid out by the bot itself so titles and links are never made up
const axios = require('axios');
const { emoji } = require('./persona');

const API = (process.env.NEWS_API_URL || 'https://cloud-dev-api-v1-ofc.vercel.app/api/news').trim();
const cache = new Map();
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const day = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });

const NEWS_WORD = /\bnews\b|පුවත්|ප්‍රවෘත්ති|නිවුස්/i;
const ASK_WORD = /\b(ada|aluth|denna|dipan|diyan|balanna|kiyanna|thiyenawada|latest|today|todays|give|show|send|tell)\b|අද|අලුත්|දෙන්න|කියන්න|බලන්න/i;
const NOT_ASK = /\b(how|fake|write|hadanna|hadala|website|api|code)\b|කොහොමද|හදන්න|හදලා/i;
// Clear requests such as "ada news denna". Other wording is judged by the AI
const isNewsRequest = (t) => t.length <= 120 && NEWS_WORD.test(t) && ASK_WORD.test(t) && !NOT_ASK.test(t);

async function load(lang) {
  const hit = cache.get(lang);
  if (hit && Date.now() - hit.at < 2 * 60 * 1000) return hit.list;
  const { data } = await axios.get(API, { params: { limit: 20, page: 1, lang }, timeout: 30000 });
  const list = (data?.result?.articles || [])
    .filter((a) => a?.title && /^https?:\/\//i.test(a.link || ''))
    .sort((a, b) => new Date(b.published) - new Date(a.published));
  if (list.length) cache.set(lang, { at: Date.now(), list });
  return list;
}

async function latest(lang) {
  if (lang === 'en') {
    const list = await load('en').catch(() => []);
    if (list.length) return list;
  }
  return load('si');
}

function render(list, lang) {
  const si = lang !== 'en';
  const today = list.some((a) => day(a.published) === day(Date.now()));
  const head = si ? (today ? 'අද අලුත්ම පුවත්' : 'අලුත්ම පුවත්') : (today ? "Today's latest news" : 'Latest news');
  const items = list.slice(0, 8).map((a, i) => {
    const when = new Date(a.published);
    const time = Number.isNaN(when.getTime()) ? '' : when.toLocaleString('en-GB',
      { timeZone: 'Asia/Colombo', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    return `<b>${i + 1}. ${esc(a.title.slice(0, 200))}</b>\n${esc(a.sourceName || '')}${time ? ` • ${time}` : ''} • <a href="${esc(a.link)}">${si ? 'සම්පූර්ණ පුවත' : 'Read more'}</a>`;
  });
  return `${emoji('news')} <b>${head}</b>\n\n${items.join('\n\n')}`;
}

module.exports = { latest, render, isNewsRequest };
