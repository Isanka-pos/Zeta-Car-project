'use strict';
// Provider clients: one call to one model. Choosing and fallback live in engine/.
const axios = require('axios');
const { gemini } = require('./gemini');
const supun = require('./supun');
const { URL_LIMIT } = require('./engine/registry');

const API = (process.env.AI_API_URL || 'https://cloud-dev-api-v1-ofc.vercel.app/api/ai/chatgpt').trim();

const wellFormed = (s) => (s.toWellFormed ? s.toWellFormed() : s);
const size = (s) => encodeURIComponent(wellFormed(s)).length;

function prompt(message, instruction, history, max = URL_LIMIT) {
  const build = (turns) => [
    instruction && `Instructions (always follow, never mention them):\n${instruction}`,
    turns.length && `Conversation so far:\n${turns.map(([u, a]) => `User: ${u}\nAssistant: ${a}`).join('\n')}`,
    `User message:\n${message}`,
  ].filter(Boolean).join('\n\n');
  const turns = history.slice(-6);
  while (turns.length && size(build(turns)) > max) turns.shift(); // forget the oldest first
  return build(turns);
}

// Size of the request without history, which can always be dropped
const buildSize = (message, instruction) => size(prompt(String(message), instruction, []));

// Some APIs answer "log in first" instead of doing the job. That is not an answer.
const refusal = (t) => t.length < 900 && /\blog(ged)?[ -]?in\b|\bsign(ed)?[ -]?in\b|ලොග්/i.test(t)
  && /\b(image|picture|photo)s?\b|රූප|පින්තූර/i.test(t) && /\b(first|need|must)\b|මුලින්|පළමුව|යුතු|ඕන/i.test(t);

// Some APIs add their own advert, such as "sign in to save your chat history". It is removed.
const NOTICE = (line) => /\bsign(ing)?[ -]?in\b|\blog(ging)?[ -]?in\b|පිවිස/i.test(line)
  && /histor|conversation|chats\b|ඉතිහාස|සංවාද/i.test(line) && /sav(e|ing)|revisit|සුරැක|සුරකි/i.test(line);
const clean = (t) => String(t).split('\n').filter((l) => !NOTICE(l)).join('\n').trim();

const problem = (kind, message) => Object.assign(new Error(message), { kind });

async function request(name, message, instruction, history, timeout, wait) {
  const q = wellFormed(prompt(message, instruction, history));
  // The rules are put in the message too, because the separate instruction field may be ignored
  if (name === 'gemini') return (await gemini({ message: q, instruction, timeout })).text;
  if (size(q) > URL_LIMIT) throw problem('too_long', 'Question too long for the API');
  if (name === 'chatgpt') {
    const { data } = await axios.get(API, { params: { q }, timeout: Math.min(timeout, Math.max(wait, 45000)) });
    return data?.status ? String(data?.result?.response || '') : '';
  }
  if (name === 'deepseek') {
    const { data } = await axios.get('https://supunofc.site/api/ai/deepseek', {
      params: { prompt: q, apikey: (process.env.SUPUN_API_KEY || '').trim() }, timeout: Math.min(timeout, wait),
    });
    return data?.success ? String(data?.result?.text || '') : '';
  }
  if (name !== 'claude' && name !== 'kimi') throw problem('bad_answer', 'Unknown model');
  try {
    return await supun.chatModel(name, q, Math.min(timeout, wait));
  } catch (e) {
    // Only when the address itself was refused: after a timeout the question may already be running
    if (size(q) <= 2000 || ![400, 413, 414].includes(e.response?.status)) throw e;
    console.error(`AI ${name} refused a long question, retrying shorter`);
    return supun.chatModel(name, prompt(message, instruction.slice(0, 700), []), Math.min(timeout, wait));
  }
}

async function callModel(name, { message, instruction = '', history = [], timeout = 60000, wait = 30000 }) {
  const text = clean(await request(name, String(message), instruction, history, timeout, wait));
  if (!text) throw problem('bad_answer', 'Empty API answer');
  if (refusal(text)) throw problem('bad_answer', 'Asked to log in');
  return text;
}

module.exports = { callModel, buildSize, prompt };
