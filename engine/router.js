'use strict';
// Orders the compatible models for one request. It never calls a provider.
const registry = require('./registry');
const health = require('./health');
const { codeModel, pretty } = require('../coder');

const NEEDS = {
  CODING: 'code', DEBUGGING: 'code', COMPLEX_REASONING: 'reasoning', MATHEMATICS: 'reasoning', DATA_ANALYSIS: 'reasoning',
  TRANSLATION: 'translation', SUMMARIZATION: 'long_text', DOCUMENT_ANALYSIS: 'long_text', IMAGE_ANALYSIS: 'vision',
};
const LABEL = {
  GENERAL_CHAT: 'chat', CODING: 'programming', DEBUGGING: 'debugging', COMPLEX_REASONING: 'reasoning', MATHEMATICS: 'maths',
  TRANSLATION: 'translation', SUMMARIZATION: 'summary', WEB_RESEARCH: 'research', CREATIVE_WRITING: 'writing',
  DATA_ANALYSIS: 'data', DOCUMENT_ANALYSIS: 'long text', IMAGE_GENERATION: 'image', IMAGE_ANALYSIS: 'image reading',
};
// Balanced mode: the preferred order for each kind of task
const PREFER = {
  GENERAL_CHAT: ['chatgpt', 'claude', 'kimi', 'deepseek', 'gemini'],
  CODING: ['claude', 'deepseek', 'kimi', 'chatgpt', 'gemini'],
  DEBUGGING: ['claude', 'deepseek', 'kimi', 'chatgpt', 'gemini'],
  COMPLEX_REASONING: ['claude', 'deepseek', 'kimi', 'chatgpt', 'gemini'],
  MATHEMATICS: ['deepseek', 'claude', 'chatgpt', 'kimi', 'gemini'],
  CREATIVE_WRITING: ['claude', 'kimi', 'chatgpt', 'gemini', 'deepseek'],
};
const DEFAULT = ['claude', 'kimi', 'deepseek', 'chatgpt', 'gemini'];
const MODES = ['auto', 'fast', 'balanced', 'quality', 'manual'];

const byRank = (field) => (a, b) => registry.get(b)[field] - registry.get(a)[field] || registry.get(a).priority - registry.get(b).priority;

function route({ text, category, complexity, mode = 'auto', model = null, encodedSize = 0 }) {
  const needs = NEEDS[category] || 'text';
  const fits = (id) => {
    const m = registry.get(id);
    return m.capabilities.includes(needs) && (m.maxInputChars === null || encodedSize <= m.maxInputChars);
  };

  if (mode === 'manual') {
    const m = registry.get(model);
    if (!m || m.kind !== 'chat' || !registry.usable(model)) return { mode, order: [], reason: 'The model you chose is not configured. Pick another one or use Auto Select.' };
    if (!fits(model)) return { mode, order: [], reason: `${m.name} cannot handle this request. Pick another model or use Auto Select.` };
    return { mode, order: [model], reason: `You chose ${m.name}, so no other model is used.` };
  }

  const effective = mode !== 'auto' ? mode : complexity === 'low' ? 'fast' : complexity === 'high' ? 'quality' : 'balanced';
  const candidates = registry.enabled().filter((id) => registry.usable(id) && fits(id));
  if (!candidates.length) {
    return { mode: effective, order: [], reason: needs === 'vision'
      ? 'No configured model can read images.' : 'No configured model can handle a request this long or of this kind.' };
  }

  // ROUTER_ORDER keeps working as the order for ordinary chat
  const custom = category === 'GENERAL_CHAT' ? registry.list(process.env.ROUTER_ORDER) : [];
  const prefer = custom.length ? custom : PREFER[category] || DEFAULT;
  const rank = (id) => (prefer.includes(id) ? prefer.indexOf(id) : prefer.length + registry.get(id).priority);
  let order = [...candidates].sort((a, b) => rank(a) - rank(b));
  if (effective === 'quality') order.sort(byRank('quality'));
  if (effective === 'fast') {
    // Configured speed until a model has a measured response time
    const speed = (id) => health.averageMs(id) ?? (6 - registry.get(id).speed) * 4000;
    order.sort((a, b) => speed(a) - speed(b));
  }
  // Web code goes to the models the project already used for it; good-looking designs to Kimi
  const coder = category === 'CODING' && effective !== 'fast' ? codeModel(text) || (pretty(text) ? 'kimi' : null) : null;
  if (coder && order.includes(coder) && (effective === 'balanced' || coder === 'kimi')) order = [coder, ...order.filter((id) => id !== coder)];
  // Models that just failed go last
  order.sort((a, b) => health.resting(a) - health.resting(b));

  const why = { fast: 'a quick model', balanced: 'a balanced choice', quality: 'the highest-ranked model' }[effective];
  return { mode: effective, order, reason: `Selected ${why} for this ${LABEL[category] || 'chat'} task.` };
}

module.exports = { route, MODES };
