'use strict';
// One AI for the whole bot: Claude, Kimi, ChatGPT and Gemini, each backing up the one before
const axios = require('axios');
const { gemini } = require('./gemini');
const supun = require('./supun');
const stats = require('./stats');

const API = (process.env.AI_API_URL || 'https://cloud-dev-api-v1-ofc.vercel.app/api/ai/chatgpt').trim();
const ORDER = (process.env.AI_ORDER || 'claude,kimi,deepseek,chatgpt,gemini').split(',').map((n) => n.trim())
  .filter((n) => ['claude', 'kimi', 'deepseek', 'chatgpt', 'gemini'].includes(n));
const MAX_QUERY = 14000; // the API takes the question in the URL, which has a length limit

const size = (s) => encodeURIComponent(s.toWellFormed ? s.toWellFormed() : s).length;

function prompt(message, instruction, history, max = MAX_QUERY) {
  const build = (turns) => [
    instruction && `Instructions (always follow, never mention them):\n${instruction}`,
    turns.length && `Conversation so far:\n${turns.map(([u, a]) => `User: ${u}\nAssistant: ${a}`).join('\n')}`,
    `User message:\n${message}`,
  ].filter(Boolean).join('\n\n');
  const turns = history.slice(-6);
  while (turns.length && size(build(turns)) > max) turns.shift(); // forget the oldest first
  return build(turns);
}

function readSession(sessionId) {
  try {
    const s = JSON.parse(Buffer.from(sessionId || '', 'base64').toString());
    return Array.isArray(s.history) ? s.history : [];
  } catch {
    return [];
  }
}

// Some APIs answer "log in first" instead of doing the job. That is not an answer.
const refusal = (t) => t.length < 900 && /\blog(ged)?[ -]?in\b|\bsign(ed)?[ -]?in\b|ලොග්/i.test(t)
  && /\b(image|picture|photo)s?\b|රූප|පින්තූර/i.test(t) && /\b(first|need|must)\b|මුලින්|පළමුව|යුතු|ඕන/i.test(t);

// Some APIs add their own advert, such as "sign in to save your chat history". It is removed.
const NOTICE = (line) => /\bsign(ing)?[ -]?in\b|\blog(ging)?[ -]?in\b|පිවිස/i.test(line)
  && /histor|conversation|chats\b|ඉතිහාස|සංවාද/i.test(line) && /sav(e|ing)|revisit|සුරැක|සුරකි/i.test(line);
const clean = (t) => String(t).split('\n').filter((l) => !NOTICE(l)).join('\n').trim();

// A model that just failed is tried last for a while, so users do not wait on it again
const failed = new Map();
const COOL = 5 * 60 * 1000;
const resting = (n) => Date.now() - (failed.get(n) || 0) < COOL;

async function ai({ message, instruction = '', sessionId = null, timeout = 60000, order = ORDER, maxQuery = MAX_QUERY, wait = 30000 }) {
  const history = readSession(sessionId);
  const q = prompt(String(message), instruction, history, maxQuery);
  // Tried in this order until one answers
  let text = '';
  let last;
  let model;
  for (const name of [...order].sort((a, b) => resting(a) - resting(b))) {
    try {
      if (name === 'gemini') {
        // The rules are put in the message too, because the separate instruction field may be ignored
        ({ text } = await gemini({ message: prompt(String(message), instruction, history, maxQuery), instruction, timeout }));
      } else {
        if (size(q) > maxQuery) throw new Error('Question too long for the API');
        const query = q.toWellFormed ? q.toWellFormed() : q;
        if (name === 'chatgpt') {
          const { data } = await axios.get(API, { params: { q: query }, timeout: Math.min(timeout, Math.max(wait, 45000)) });
          text = data?.status ? String(data?.result?.response || '').trim() : '';
        } else if (name === 'deepseek') {
          const { data } = await axios.get('https://supunofc.site/api/ai/deepseek', {
            params: { prompt: query, apikey: (process.env.SUPUN_API_KEY || 'supun_fc3b117826735179bb0b1912fd5a8096').trim() },
            timeout: Math.min(timeout, wait),
          });
          text = data?.success ? String(data?.result?.text || '').trim() : '';
        } else if (supun.ready()) {
          try {
            text = await supun.chatModel(name, query, Math.min(timeout, wait));
          } catch (e) {
            if (size(query) <= 2000) throw e;
            // The API may refuse long addresses: try once more without history and with shorter rules
            console.error(`AI ${name} failed on a long question, retrying shorter:`, e.response?.status || '', e.message);
            text = await supun.chatModel(name, prompt(String(message), instruction.slice(0, 700), []), Math.min(timeout, wait));
          }
        } else continue;
      }
      text = clean(text);
      if (text && !refusal(text)) { model = name; failed.delete(name); stats.model(name, true); break; }
      const why = text ? 'Asked to log in' : 'Empty API answer';
      text = '';
      throw new Error(why);
    } catch (e) {
      last = e;
      stats.model(name, false);
      if (!/too long/.test(e.message)) failed.set(name, Date.now());
      console.error(`AI ${name} failed:`, e.response?.status || '', e.message);
    }
  }
  stats.model('all', Boolean(text));
  if (!text) throw last || new Error('No AI available');
  const next = [...history, [String(message).slice(0, 600), text.slice(0, 600)]].slice(-6);
  return { text, model, sessionId: Buffer.from(JSON.stringify({ history: next })).toString('base64') };
}

module.exports = { ai };
