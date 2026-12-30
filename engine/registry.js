'use strict';
// The one list of models. Only integrations that exist in this project are listed.
// quality / speed (1-5) are configured rankings used for ordering, not benchmarks.
// null = the provider does not publish the value, so none is guessed.
const URL_LIMIT = 14000; // encoded characters: the question travels in the web address

const supunKey = () => Boolean((process.env.SUPUN_API_KEY || '').trim());
const TEXT = ['text', 'code', 'reasoning', 'translation', 'long_text'];

const model = (m) => Object.freeze({
  kind: 'chat', capabilities: TEXT, contextWindow: null, maxOutputTokens: null, maxInputChars: URL_LIMIT, cost: null,
  configured: () => true, ...m,
});

const MODELS = Object.freeze([
  model({ id: 'claude', name: 'Claude', provider: 'Supun API', quality: 5, speed: 2, priority: 1, configured: supunKey }),
  model({ id: 'kimi', name: 'Kimi', provider: 'Supun API', quality: 4, speed: 2, priority: 2, configured: supunKey }),
  model({ id: 'deepseek', name: 'DeepSeek', provider: 'Supun API', quality: 4, speed: 3, priority: 3, configured: supunKey }),
  model({ id: 'chatgpt', name: 'ChatGPT', provider: 'Cloud Dev API', quality: 3, speed: 5, priority: 4 }),
  // Sent as a POST form, so the web address limit does not apply
  model({ id: 'gemini', name: 'Gemini', provider: 'Google web', quality: 3, speed: 1, priority: 5, maxInputChars: null }),
  model({ id: 'flux', name: 'Flux image', provider: 'Supun API', kind: 'tool', capabilities: ['image_generation'], priority: 1, configured: supunKey }),
  model({ id: 'logo', name: 'Logo templates', provider: 'Supun API (design.com)', kind: 'tool', capabilities: ['logo_templates'], priority: 1, configured: supunKey }),
]);

const BY_ID = new Map(MODELS.map((m) => [m.id, m]));
const DEFAULT_ORDER = 'claude,kimi,deepseek,chatgpt,gemini';
const list = (v) => String(v || '').split(',').map((n) => n.trim()).filter((n) => BY_ID.get(n)?.kind === 'chat');

// AI_ORDER in .env decides which chat models may be used
function enabled() {
  const set = list(process.env.AI_ORDER || DEFAULT_ORDER);
  return set.length ? set : list(DEFAULT_ORDER);
}
const usable = (id) => {
  const m = BY_ID.get(id);
  return Boolean(m && m.configured() && (m.kind !== 'chat' || enabled().includes(id)));
};

module.exports = { MODELS, get: (id) => BY_ID.get(id), usable, enabled, list, URL_LIMIT };
