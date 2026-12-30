'use strict';
// "<words> kiyala voice ekak ewanna": the user's own words are spoken, not an AI rewrite
const V = '(?:voice|වොයිස්)(?:\\s*(?:msg|message|note|clip))?';
const EK = '(?:\\s*(?:ekakin|ekak|eken|eka|එකකින්|එකක්|එකෙන්|එක))?';
const SO = '(?:kiyala|kiyla|කියලා|කියල)';
const DO = '(?:kiyanna|kiyapan|kiyahan|ewanna|evanna|denna|dipan|dapan|danna|hadanna|hadala denna|කියන්න|එවන්න|දෙන්න|දාන්න|හදන්න|හදලා දෙන්න)';
const SAY = '(?:kiyanna|kiyapan|ewanna|evanna|කියන්න|එවන්න)';
const END = '(?:\\s+(?:machan|plz|pls|please|මචන්))?[\\s.!]*$';
const PATTERNS = [
  `^([\\s\\S]+?)\\s+${SO}\\s+${V}${EK}\\s+${DO}${END}`,
  `^${V}${EK}\\s+([\\s\\S]+?)\\s+${SO}\\s+${SAY}${END}`,
  `^(?:say|speak)\\s+([\\s\\S]+?)\\s+(?:in|as|with)\\s+(?:a\\s+)?${V}[\\s.!]*$`,
].map((p) => new RegExp(p, 'i'));
// A question or "read that" is not a text to repeat: the AI handles those
const NOT_WORDS = /\b(mokakda|mokadda|monawada|kawda|hadanne|karanne|wenne|what|how)\b|මොකක්ද|මොනවද|කවුද|හදන්නේ|කරන්නේ|වෙන්නේ/i;
const REFERENCE = /^(eka|oka|meka|uda eka|ara eka|that|this|it|ඒක|ඕක|මේක|උඩ එක)$/i;

function sayIntent(text) {
  for (const p of PATTERNS) {
    const m = String(text).trim().match(p);
    if (!m) continue;
    const quoted = m[1].trim().match(/^["“'‘]([\s\S]+)["”'’]$/);
    if (quoted) return quoted[1].trim();
    const words = m[1].trim();
    return NOT_WORDS.test(words) || REFERENCE.test(words) ? null : words;
  }
  return null;
}

module.exports = { sayIntent };
