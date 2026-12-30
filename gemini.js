/***
  @ Base: https://gemini.google.com/
  @ Credit: Indumina
  @ Note: Gemini chat with session and instruction support.
***/
'use strict';
const axios = require('axios');

function headers(cookie = '') {
  const h = {
    'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
    'accept-language': 'en-US,en;q=0.9',
    'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
  };
  if (cookie) h.cookie = cookie;
  return h;
}

async function gemini({ message, instruction = '', sessionId = null, timeout = 60000 }) {
  if (!message || !String(message).trim()) throw new Error('Message is required.');
  let resume = null;
  let cookie = null;
  if (sessionId) {
    try {
      const s = JSON.parse(Buffer.from(sessionId, 'base64').toString());
      resume = Array.isArray(s.resumeArray) ? s.resumeArray : null;
      cookie = s.cookie || null;
    } catch (e) { console.error('Bad session:', e.message); }
  }

  if (!cookie) {
    const res = await axios.post(
      'https://gemini.google.com/_/BardChatUi/data/batchexecute?rpcids=maGuAc&source-path=%2F&bl=boq_assistant-bard-web-server_20250814.06_p1&f.sid=-7816331052118000090&hl=en-US&_reqid=173780&rt=c',
      'f.req=%5B%5B%5B%22maGuAc%22%2C%22%5B0%5D%22%2Cnull%2C%22generic%22%5D%5D%5D&',
      { headers: headers(), timeout },
    );
    cookie = res.headers['set-cookie']?.[0]?.split('; ')[0] || '';
  }

  const n = null;
  const body = [
    [String(message), 0, n, n, n, n, 0],
    ['en-US'],
    resume || ['', '', '', n, n, n, n, n, n, ''],
    n, n, n, [1], 1, n, n, 1, 0, n, n, n, n, n, [[0]], 1, n, n, n, n, n,
    ['', '', instruction, n, n, n, n, n, 0, n, 1, n, n, n, []],
    n, n, 1, n, n, n, n, n, n, n,
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    1, n, n, n, n, [1],
  ];

  const { data } = await axios.post(
    'https://gemini.google.com/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate?bl=boq_assistant-bard-web-server_20250729.06_p0&f.sid=4206607810970164620&hl=en-US&_reqid=2813378&rt=c',
    new URLSearchParams({ 'f.req': JSON.stringify([n, JSON.stringify(body)]) }).toString(),
    {
      headers: { ...headers(cookie), 'x-goog-ext-525001261-jspb': '[1,null,null,null,"9ec249fc9ad08861",null,null,null,[4]]' },
      timeout,
    },
  );

  let parsed = null;
  for (const m of Array.from(String(data).matchAll(/^\d+\n(.+?)\n/gm)).reverse()) {
    try {
      const c = JSON.parse(JSON.parse(m[1])?.[0]?.[2]);
      if (c?.[4]?.[0]?.[1]?.[0]) { parsed = c; break; }
    } catch { /* not an answer chunk */ }
  }
  if (!parsed) throw new Error('Failed to parse Gemini response.');

  const next = [...(Array.isArray(parsed[1]) ? parsed[1] : []), parsed[4][0][0]];
  return {
    text: String(parsed[4][0][1][0]),
    sessionId: Buffer.from(JSON.stringify({ resumeArray: next, cookie })).toString('base64'),
  };
}

module.exports = { gemini };
