'use strict';
// Each visitor's routing mode, kept with the existing saved-data system
const { SavedMap } = require('../store');
const registry = require('./registry');
const { MODES } = require('./router');

const saved = new SavedMap('web_prefs');

function get(user) {
  const p = saved.get(user);
  if (!p || !MODES.includes(p.mode)) return { mode: 'auto', model: null };
  return { mode: p.mode, model: p.model || null };
}

// Returns null when the values are not allowed
function set(user, mode, model) {
  if (!MODES.includes(mode)) return null;
  if (mode === 'manual' && !(typeof model === 'string' && registry.get(model)?.kind === 'chat' && registry.usable(model))) return null;
  const next = { mode, model: mode === 'manual' ? model : null };
  saved.set(user, next);
  return next;
}

module.exports = { get, set };
