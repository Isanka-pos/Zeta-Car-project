'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { create, parsePlan } = require('../autopilot');

const plan = JSON.stringify({ steps: [{ agent: 'research', title: 'a' }, { agent: 'coding', title: 'b' }, { agent: 'analysis', title: 'c', after: [1, 2] }] });
const answer = (a) => ({ text: a.instruction.includes('Planner') ? plan : 'VERDICT: PASS\nok', route: { name: 'M' } });
const wait = () => new Promise((r) => setTimeout(r, 40));
function setup(fn = answer, store = new Map()) {
  const ap = create({ store, chat: async (a) => { await new Promise((r) => setTimeout(r, 3)); return fn(a); } });
  return { ap, store, start: () => ap.act('u', { action: 'start', goal: 'g' }), get: () => ap.list('u')[0] };
}

test('parallel then dependent steps, then review', async () => {
  const seen = []; let now = 0; let peak = 0;
  const ap = create({ store: new Map(), chat: async (a) => { seen.push(a.text); peak = Math.max(peak, ++now); await new Promise((r) => setTimeout(r, 3)); now--; return answer(a); } });
  ap.act('u', { action: 'start', goal: 'g' }); await wait();
  assert.deepStrictEqual(seen.slice(1, 4), ['a', 'b', 'c']);
  assert.strictEqual(peak, 2);
  assert.strictEqual(ap.list('u')[0].status, 'completed');
});
test('retries once, skips dependents, manual retry keeps done work', async () => {
  let down = true; let calls = 0;
  const s = setup((a) => { if (a.text === 'a') { calls++; if (down) throw new Error('x'); } return answer(a); });
  const id = s.start(); await wait();
  assert.strictEqual(calls, 2);
  assert.deepStrictEqual(s.get().steps.map((x) => x.status), ['failed', 'done', 'skipped', 'skipped']);
  down = false; s.ap.act('u', { action: 'retry', id }); await wait();
  assert.strictEqual(s.get().status, 'completed');
});
test('pause, resume, cancel and ownership', async () => {
  const s = setup();
  const id = s.start(); s.ap.act('u', { action: 'pause', id }); await wait();
  assert.strictEqual(s.get().status, 'paused');
  assert.throws(() => s.ap.act('other', { action: 'resume', id }), { status: 404 });
  assert.deepStrictEqual(s.ap.list('other'), []);
  s.ap.act('u', { action: 'resume', id }); s.ap.act('u', { action: 'cancel', id }); await wait();
  assert.strictEqual(s.get().status, 'cancelled');
});
test('restart marks tasks failed; bad plans and input are handled', () => {
  const store = new Map([['t', { id: 't', user: 'u', status: 'running', steps: [], log: [], created: 1 }]]);
  assert.strictEqual(create({ store, chat: answer }).list('u')[0].status, 'failed');
  assert.deepStrictEqual(parsePlan('nonsense'), []);
  assert.throws(() => create({ store, chat: answer }).act('u', { action: 'start', goal: '' }), { status: 400 });
});
