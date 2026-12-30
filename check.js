'use strict';
// Run "node check.js" on the server to see which APIs work there
require('dotenv').config();
const axios = require('axios');
const supun = require('./supun');

async function test(name, job) {
  const started = Date.now();
  try {
    await job();
    console.log(`OK    ${name} (${Date.now() - started} ms)`);
  } catch (e) {
    console.log(`FAIL  ${name}: ${e.response?.status || ''} ${e.message}`);
  }
}

(async () => {
  const long = `${'This is a long test sentence. '.repeat(150)}Reply with OK.`;
  for (const model of ['claude', 'kimi']) {
    await test(`${model}, short question`, () => supun.chatModel(model, 'Hi', 60000));
    await test(`${model}, long question`, () => supun.chatModel(model, long, 60000));
  }
  await test('chatgpt', async () => {
    const url = process.env.AI_API_URL || 'https://cloud-dev-api-v1-ofc.vercel.app/api/ai/chatgpt';
    const { data } = await axios.get(url, { params: { q: 'Hi' }, timeout: 60000 });
    if (!data?.status) throw new Error('Empty answer');
  });
  await test('voice', () => supun.voice('ආයුබෝවන්'));
})();
