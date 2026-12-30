'use strict';
// Health comes only from real requests (no paid pings). Kept in memory, no message text.
const stats = new Map();
const COOL = { auth: 15 * 60000, rate_limit: 5 * 60000, timeout: 5 * 60000, server: 2 * 60000, network: 60000, bad_answer: 2 * 60000 };

const entry = (id) => {
  if (!stats.has(id)) stats.set(id, { ok: 0, fail: 0, timeouts: 0, totalMs: 0, lastOk: 0, lastFail: 0, until: 0, lastKind: '' });
  return stats.get(id);
};

function success(id, ms) {
  const s = entry(id);
  s.ok++; s.totalMs += ms; s.lastOk = Date.now(); s.until = 0; s.lastKind = '';
}

function failure(id, kind, retryAfterMs = 0) {
  const s = entry(id);
  s.fail++; s.lastFail = Date.now(); s.lastKind = kind;
  if (kind === 'timeout') s.timeouts++;
  s.until = Date.now() + Math.min(Math.max(retryAfterMs, COOL[kind] || 0), 30 * 60000);
}

const resting = (id) => Date.now() < (stats.get(id)?.until || 0);
const averageMs = (id) => { const s = stats.get(id); return s?.ok ? Math.round(s.totalMs / s.ok) : null; };

function report(id) {
  const s = stats.get(id) || { ok: 0, fail: 0, timeouts: 0, lastOk: 0 };
  let status = 'untested';
  if (resting(id)) status = 'failing';
  else if (s.lastOk && s.lastOk >= (s.lastFail || 0)) status = 'working';
  else if (s.fail) status = 'retry';
  return { status, ok: s.ok, fail: s.fail, timeouts: s.timeouts, avgMs: averageMs(id), lastOk: s.lastOk || null };
}

module.exports = { success, failure, resting, averageMs, report, reset: () => stats.clear() };
