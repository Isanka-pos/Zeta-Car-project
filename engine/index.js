'use strict';
// ZETA Smart Model Engine: classify, route, fall back, remember what happened
const registry = require('./registry');
const health = require('./health');
const preferences = require('./preferences');
const { classify } = require('./classifier');
const { route } = require('./router');
const { runWithFallback } = require('./fallback');
const { callModel, buildSize } = require('../ai');
const stats = require('../stats');

const history = new Map(); // user -> latest choices (no message text)
const KEEP = 20;

function record(user, item) {
  if (!history.has(user) && history.size >= 500) history.delete(history.keys().next().value);
  history.set(user, [item, ...(history.get(user) || [])].slice(0, KEEP));
}

const card = (id) => ({ model: id, name: registry.get(id)?.name || null, provider: registry.get(id)?.provider || null });

const fail = (status, message, info) => Object.assign(new Error(message), { status, route: info });

// One chat answer from the best compatible model
async function chat({ user, text, message = text, instruction = '', turns = [], category, timeout = 60000, wait = 30000, budget = 140000 }) {
  const started = Date.now();
  const found = classify(text);
  if (category && category !== found.category) Object.assign(found, { category, complexity: found.complexity === 'low' ? 'medium' : found.complexity });
  const pref = preferences.get(user);
  const plan = route({ text, ...found, ...pref, encodedSize: buildSize(message, instruction) });
  const info = { category: found.category, complexity: found.complexity, userMode: pref.mode, mode: plan.mode, reason: plan.reason, attempts: [] };
  const finish = (extra) => {
    Object.assign(info, extra, { ms: Date.now() - started, at: Date.now() });
    record(user, info);
    return info;
  };
  if (!plan.order.length) throw fail(422, plan.reason, finish({ model: null, fallback: false }));
  try {
    const r = await runWithFallback(plan.order, (id, limit) => callModel(id, { message, instruction, history: turns, timeout: limit, wait }),
      { deadline: Date.now() + budget, timeout, onResult: (id, ok) => stats.model(id, ok) });
    stats.model('all', true);
    const used = r.attempts.length > 0;
    return { text: r.text, route: finish({ ...card(r.model), attempts: r.attempts, fallback: used,
      reason: used ? `${registry.get(plan.order[0]).name} did not answer, so ${registry.get(r.model).name} was used.` : plan.reason }) };
  } catch (e) {
    if (!e.attempts) throw e;
    stats.model('all', false);
    const manual = pref.mode === 'manual';
    throw fail(502, manual ? `${registry.get(plan.order[0]).name} did not answer. Try again, or switch to Auto Select.`
      : 'No compatible model answered. Please try again in a moment.', finish({ model: null, attempts: e.attempts, fallback: e.attempts.length > 1 }));
  }
}

// Image and logo tools: run once (never repeated, to avoid making it twice) and tracked
async function tool(user, id, job) {
  const started = Date.now();
  const info = { category: 'IMAGE_GENERATION', mode: 'tool', ...card(id), attempts: [], fallback: false,
    reason: id === 'logo' ? 'Used the logo tool for this logo request.' : 'Used the image model to draw your picture.' };
  if (!registry.usable(id)) {
    record(user, { ...info, model: null, ms: 0, at: Date.now(), reason: 'The image provider is not configured.' });
    throw fail(503, 'Image tools are not set up on this server.');
  }
  try {
    const out = await job();
    health.success(id, Date.now() - started);
    record(user, { ...info, ms: Date.now() - started, at: Date.now() });
    return { ...out, route: { ...info, ms: Date.now() - started } };
  } catch (e) {
    health.failure(id, require('./fallback').kindOf(e));
    record(user, { ...info, ms: Date.now() - started, at: Date.now(), reason: 'The image provider did not answer.' });
    throw e;
  }
}

// Everything the dashboard may see: names, capabilities and counts, never keys or addresses
function dashboard(user) {
  return {
    prefs: preferences.get(user),
    history: history.get(user) || [],
    models: registry.MODELS.map((m) => {
      const configured = registry.usable(m.id);
      return { id: m.id, name: m.name, provider: m.provider, kind: m.kind, capabilities: m.capabilities, contextWindow: m.contextWindow,
        maxOutputTokens: m.maxOutputTokens, maxInputChars: m.maxInputChars, priority: m.priority, cost: m.cost, configured,
        ...health.report(m.id), ...(configured ? {} : { status: 'off' }) };
    }),
  };
}

module.exports = { chat, tool, dashboard, classify, setPreference: preferences.set };
