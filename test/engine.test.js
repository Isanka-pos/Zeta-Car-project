'use strict';
// npm test. Provider replies are simulated here only; no real API is called and no real data is touched.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const fs = require('fs');

let behave = () => 'ok';
const calls = [];
const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { response: { status, headers: {} } });
const timeout = () => Object.assign(new Error('timeout of 1ms exceeded'), { code: 'ECONNABORTED' });
const who = (url) => /claude|kimi|deepseek|chatgpt|flux|logo-gen/.exec(url)?.[0] || (/gemini/.test(url) ? 'gemini' : 'other');
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(200)]);
async function reply(url, params) {
  const id = who(url);
  calls.push({ id, params });
  const out = behave(id, params);
  if (out instanceof Error) throw out;
  if (id === 'flux') return { data: png };
  if (id === 'logo-gen') return { data: { result: { assets: [{ imageUrl: 'https://dynamic.design.com/a.png', designName: 'A' }] } } };
  if (id === 'chatgpt') return { data: { status: true, result: { response: out } } };
  if (id === 'gemini') throw new Error('gemini is offline in tests');
  return { data: { success: true, result: { text: out } } };
}
const axios = { get: (url, o = {}) => reply(url, o.params), post: (url) => reply(url) };
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'axios') return axios;
  if (request === 'mongodb') return { MongoClient: class {} };
  if (request === 'dotenv') return { config() {} };
  return load.call(this, request, ...rest);
};
// Saved chats and preferences stay in memory
fs.writeFileSync = () => {}; fs.renameSync = () => {}; fs.mkdirSync = () => {};
const read = fs.readFileSync;
fs.readFileSync = (p, ...a) => { if (/[\\/]data[\\/]/.test(String(p))) throw Object.assign(new Error('none'), { code: 'ENOENT' }); return read(p, ...a); };
process.env.SUPUN_API_KEY = 'test-key';
console.error = () => {};

const { classify } = require('../engine/classifier');
const { route } = require('../engine/router');
const health = require('../engine/health');
const registry = require('../engine/registry');
const { start } = require('../webapp/server');

test('classification', () => {
  const cases = {
    'What is 2 + 2?': 'MATHEMATICS', hi: 'GENERAL_CHAT', 'Build a complete professional website': 'CODING',
    'Explain this TypeError: x is not a function in my code': 'DEBUGGING', 'Analyze this image': 'IMAGE_ANALYSIS',
    'create an image of a blue city': 'IMAGE_GENERATION', 'zeta logo ekak hadala denna': 'IMAGE_GENERATION',
    'translate this to Sinhala': 'TRANSLATION', 'summarize this: a b c': 'SUMMARIZATION', 'write a poem about rain': 'CREATIVE_WRITING',
    'why is the sky blue, compare two theories': 'COMPLEX_REASONING', 'ada aluth puwath monawada latest news': 'WEB_RESEARCH',
    'what is the average of this csv data': 'DATA_ANALYSIS', 'review this document for me': 'DOCUMENT_ANALYSIS',
  };
  for (const [text, want] of Object.entries(cases)) assert.strictEqual(classify(text).category, want, text);
});

test('routing modes', () => {
  health.reset();
  const go = (text, mode, model, encodedSize) => route({ text, ...classify(text), mode, model, encodedSize });
  assert.strictEqual(go('hi', 'auto').order[0], 'chatgpt');
  assert.strictEqual(go('hi', 'fast').order[0], 'chatgpt');
  assert.strictEqual(go('hi', 'quality').order[0], 'claude');
  assert.strictEqual(go('Build a complete professional website', 'auto').order[0], 'claude');
  assert.strictEqual(go('lassana website ekak hadanna', 'auto').order[0], 'kimi');
  assert.deepStrictEqual(go('hi', 'manual', 'kimi').order, ['kimi']);
  assert.deepStrictEqual(go('hi', 'manual', 'flux').order, []);
  assert.deepStrictEqual(go('hi', 'manual', 'nope').order, []);
  assert.deepStrictEqual(go('Analyze this image', 'auto').order, []);
  assert.deepStrictEqual(go('hi', 'auto', null, 50000).order, ['gemini']);
  health.failure('chatgpt', 'server');
  assert.strictEqual(go('hi', 'auto').order.at(-1), 'chatgpt');
  health.reset();
});

test('unconfigured models are never routed', () => {
  process.env.SUPUN_API_KEY = '';
  const r = route({ text: 'hi', ...classify('hi'), mode: 'quality' });
  assert.deepStrictEqual(r.order, ['chatgpt', 'gemini']);
  assert.strictEqual(registry.usable('flux'), false);
  process.env.SUPUN_API_KEY = 'test-key';
});

test('web app', async (t) => {
  const server = start(8123);
  await new Promise((r) => server.on('listening', r));
  t.after(() => server.close());
  const client = () => {
    let cookie = '';
    return async (path, body) => {
      const r = await fetch(`http://localhost:8123${path}`, body
        ? { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) } : { headers: { cookie } });
      cookie ||= (r.headers.get('set-cookie') || '').split(';')[0];
      const type = r.headers.get('content-type');
      return { status: r.status, data: /json/.test(type) ? await r.json() : await r.text() };
    };
  };
  const say = (api, text, extra) => api('/api/chat', { mode: 'agent', text, ...extra });
  const fresh = () => { health.reset(); calls.length = 0; behave = (id) => `hello from ${id}`; };

  await t.test('auto choice, history kept, page served', async () => {
    fresh(); const api = client();
    assert.match((await api('/')).data, /SMART MODEL ENGINE/);
    const a = (await say(api, 'hi')).data;
    assert.strictEqual(a.route.model, 'chatgpt'); assert.strictEqual(calls.length, 1);
    await say(api, 'good morning', { id: a.id });
    assert.match(calls.at(-1).params.q, /User: hi/);
    assert.strictEqual((await api('/api/history')).data[0].turns.length, 2);
    assert.strictEqual((await api('/api/engine')).data.history.length, 2);
  });

  for (const [name, error, kind] of [['server error', () => httpError(500), 'server'], ['rate limit', () => httpError(429), 'rate_limit'],
    ['timeout', timeout, 'timeout'], ['bad key', () => httpError(401), 'auth'], ['empty answer', () => '', 'bad_answer']]) {
    await t.test(`fallback after ${name}`, async () => {
      fresh(); behave = (id) => (id === 'chatgpt' ? error() : `hello from ${id}`);
      const r = (await say(client(), 'hi')).data;
      assert.strictEqual(r.route.model, 'deepseek'); // next in the fast order
      assert.deepStrictEqual(r.route.attempts, [{ model: 'chatgpt', kind }]);
      assert.strictEqual(calls.filter((c) => c.id === 'chatgpt').length, 1);
    });
  }

  await t.test('all fail: clear error, each model once, no private detail', async () => {
    fresh(); behave = () => new Error('secret-host.internal refused key=abc');
    const r = await say(client(), 'hi');
    assert.strictEqual(r.status, 502);
    assert.ok(!JSON.stringify(r.data).includes('secret'));
    assert.strictEqual(r.data.route.attempts.length, 5);
    assert.strictEqual(new Set(calls.map((c) => c.id)).size, calls.length);
  });

  await t.test('attempt limit', async () => {
    fresh(); behave = () => httpError(500); process.env.MODEL_MAX_ATTEMPTS = '2';
    assert.strictEqual((await say(client(), 'hi')).data.route.attempts.length, 2);
    delete process.env.MODEL_MAX_ATTEMPTS;
  });

  await t.test('manual choice is never swapped', async () => {
    fresh(); const api = client();
    assert.strictEqual((await api('/api/engine/prefs', { mode: 'manual', model: 'kimi' })).status, 200);
    assert.strictEqual((await say(api, 'hi')).data.route.model, 'kimi');
    behave = () => httpError(500); calls.length = 0;
    const r = await say(api, 'hi again');
    assert.strictEqual(r.status, 502); assert.match(r.data.error, /Auto Select/);
    assert.deepStrictEqual(calls.map((c) => c.id), ['kimi']);
    assert.strictEqual((await api('/api/engine')).data.prefs.model, 'kimi');
    assert.strictEqual((await api('/api/engine/prefs', { mode: 'auto' })).data.prefs.mode, 'auto');
  });

  await t.test('preferences are validated and private to each visitor', async () => {
    fresh(); const a = client(); const b = client();
    for (const bad of [{ mode: 'x' }, { mode: 'manual', model: 'flux' }, { mode: 'manual', model: '__proto__' }, { mode: 'manual' }]) {
      assert.strictEqual((await a('/api/engine/prefs', bad)).status, 400);
    }
    await a('/api/engine/prefs', { mode: 'quality' });
    assert.strictEqual((await b('/api/engine')).data.prefs.mode, 'auto');
    assert.ok(!JSON.stringify((await a('/api/engine')).data).match(/test-key|supunofc\.site|vercel/));
  });

  await t.test('unsupported image reading says so and calls nothing', async () => {
    fresh(); const r = (await say(client(), 'Analyze this image')).data;
    assert.match(r.text, /can read images/); assert.strictEqual(calls.length, 0);
  });

  await t.test('image and logo tools still work and are not repeated', async () => {
    fresh(); const api = client();
    const img = (await say(api, 'create an image of a blue city')).data;
    const logo = (await say(api, 'zeta logo ekak hadala denna')).data;
    assert.strictEqual(logo.text, 'Logo templates for "Zeta" (design.com)');
    assert.strictEqual(logo.route.model, 'logo');
    if (img.route?.model === 'flux') assert.strictEqual(img.files.length, 1);
    fresh(); behave = () => httpError(500);
    assert.strictEqual((await say(api, 'logo ekak hadanna nama Zeta')).status, 502);
    assert.strictEqual(calls.length, 1);
  });

  await t.test('model tool tags, code requests and old features', async () => {
    fresh(); const api = client();
    behave = (id, p) => (/expert developer/.test(p.q || p.prompt) ? '```js a.js\nconst a = 1;\n```' : '[CODE]');
    const code = (await say(api, 'Write code for a JavaScript debounce')).data;
    assert.match(code.text, /const a = 1/); assert.strictEqual(code.route.category, 'CODING');
    fresh(); assert.match((await say(api, 'oyage nama mokakda')).data.text, /Zeta Ai/); assert.strictEqual(calls.length, 0);
    const id = (await say(api, 'hi')).data.id;
    await api('/api/delete', { id });
    assert.ok(!(await api('/api/history')).data.some((c) => c.id === id));
  });
});
