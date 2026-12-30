'use strict';
// Tries the routed models one by one. Each model is tried once, so it can never loop.
const health = require('./health');

const MAX = () => Math.min(Math.max(Number(process.env.MODEL_MAX_ATTEMPTS) || 5, 1), 10);

// Only a short category is kept or shown, never the provider's own message
function kindOf(e) {
  const status = e.response?.status;
  if (e.kind) return e.kind;
  if (status === 429) return 'rate_limit';
  if (status === 401 || status === 403) return 'auth';
  if (status === 413 || status === 414) return 'too_long';
  if (status) return 'server';
  if (e.code === 'ECONNABORTED' || e.code === 'ETIMEDOUT' || /timeout/i.test(e.message)) return 'timeout';
  return 'network';
}

const retryAfter = (e) => (Number(e.response?.headers?.['retry-after']) || 0) * 1000;

async function runWithFallback(order, call, { deadline, timeout, onResult = () => {} }) {
  const attempts = [];
  for (const id of order.slice(0, MAX())) {
    const left = deadline - Date.now();
    if (left < 3000) break; // the user has stopped waiting: start nothing new
    const started = Date.now();
    try {
      const text = await call(id, Math.min(timeout, left));
      health.success(id, Date.now() - started);
      onResult(id, true);
      return { text, model: id, attempts };
    } catch (e) {
      const kind = kindOf(e);
      // A question that is too long says nothing about the model's health
      if (kind !== 'too_long') health.failure(id, kind, retryAfter(e));
      onResult(id, false);
      attempts.push({ model: id, kind });
      console.error(`AI ${id} failed:`, e.response?.status || '', e.message);
    }
  }
  throw Object.assign(new Error('All compatible models failed'), { attempts });
}

module.exports = { runWithFallback, kindOf };
