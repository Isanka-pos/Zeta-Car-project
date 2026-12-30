'use strict';
// Finds only the name a logo should show, never the whole request
const LOGO = /\blogos?\b|ලෝගෝ/i;

// "meke api ai ekata" says who is asked, it is not part of the name
const ADDRESS = /(^|\s)(?:(?:meke|mekata|oyage|ape)\s+)?(?:(?:api\s+)?ai\s+(?:eken|ekata|ekat|eke)|api\s+(?:eken|ekata|ekat|eke)|bot\s+(?:eken|ekata))(?=\s|$)/gi;

// Words of the request itself
const CORE = /^(mata|mage|mama|oya|oyata|apita|api|apata|ape|machan|bro|ayye|aiye|sir|plz|pls|please|hi|hello|hey|a|an|the|me|meka|meke|mekata|my|our|i|can|could|you|u|would|like|to|create|make|makes|generate|design|draw|build|need|needs|want|wants|give|send|ekak|ekk|eka|ekata|ekat|eken|hada\S*|heda\S*|hdla|hdnn|hdpn|denna\S*|denawa\S*|dennako|dipan\S*|diyan|diyo|karala|karanna|krnna|krla|ona|oni|oone|onee|onna|puluwan\S*|puluwn\S*|logo|logos|kiyala|kiyla|kiyna|kiyana|namin|nama|namata|namen|name|named|called|with|for|of|is|it|thiyena|thiyenna|thiyen|yodala|dala|daala|gahala|wage|wagema|dan|danata|thawa|ko|ne|neda|nam|ehenam|hari|ow|මට|මගේ|අපිට|අපේ|මචන්|එකක්|එක|එකට|එකකට|ඒකට|මේකට|හද\S*|හැද\S*|දෙන්න\S*|දෙනවද\S*|කරලා|කරන්න|ඕන\S*|පුළුවන්\S*|ලෝගෝ|කියලා|කියන|නමින්|නම|තියෙන|යොදලා|දාලා|වගේ)$/i;
// Skipped before a name in "for my shop Zeta"
const KIND = /^(shop|company|brand|business|channel|page|team)$/i;
// Words that describe the look, dropped only when the name was not marked
const LOOK = /^(lassana\S*|supiri\S*|niyama\S*|patta|gammata\S*|maru|beautiful|nice|cool|best|new|aluth|professional|pro|modern|simple|stylish|3d|hd|gaming|style|quality|blue|red|green|black|white|purple|yellow|gold|pink|orange|color|colour|paata|paatin|shop|company|brand|business|channel|page|team|ලස්සන|සුපිරි|අලුත්|පාට|පාටින්)$/i;

const split = (t) => String(t).split(/[\s,!?;:|]+|\.(?=\s|$)/).filter(Boolean);
const capital = (s) => (s === s.toLowerCase() ? s.replace(/(^|\s)([a-z])/g, (_, a, b) => a + b.toUpperCase()) : s);
const done = (list) => capital(list.join(' ').replace(/^["'“”‘’\-\[\]]+|["'“”‘’\-\[\]]+$/g, '').slice(0, 40).trim());

// Words after "for / named / nama": skip the request words, then take the name
function after(list) {
  let i = 0;
  while (i < list.length && (CORE.test(list[i]) || KIND.test(list[i]))) i++;
  const out = [];
  while (i < list.length && !CORE.test(list[i])) out.push(list[i++]);
  return out;
}
// Words before "kiyala / namin"
function before(list) {
  let end = list.length;
  while (end && CORE.test(list[end - 1])) end--;
  let start = end;
  while (start && !CORE.test(list[start - 1])) start--;
  const out = list.slice(start, end);
  while (out.length > 1 && LOOK.test(out[0])) out.shift();
  return out;
}

function logoName(text) {
  const raw = String(text).replace(ADDRESS, '$1').trim();
  const quoted = /(?:^|\s)["“'‘]([^"”'’\n]{1,40})["”'’]/.exec(raw)?.[1];
  if (quoted) return quoted.trim();
  const marked = /(?:^|\s)(?:kiyala|kiyla|kiyana|namin|කියලා|කියන|නමින්)(?=\s|$)/i.exec(raw);
  if (marked) { const n = before(split(raw.slice(0, marked.index))); if (n.length) return done(n); }
  const named = /(?:^|\s)(?:for|named|called|name is|nama|නම)\s+(.+)/i.exec(raw);
  if (named) { const n = after(split(named[1])); if (n.length) return done(n); }
  return done(split(raw).filter((w) => !CORE.test(w) && !LOOK.test(w)));
}

// The AI's tag value is normally just the name; if it copied the request, it is cleaned
function cleanValue(value) {
  const v = String(value).trim().replace(/^["“']|["”']$/g, '');
  return /\b(logo|ekak|ekk|hada\w*|denna|dipan|make|create|generate|design)\b|ලෝගෝ|එකක්|හද|දෙන්න/i.test(v) ? logoName(v) : v.slice(0, 40).trim();
}

// A clear request for a new logo. Questions and code changes are left to the AI.
const WANT = /ekak|ekk|එකක්|\b(make|create|generate|design|draw|need|want|give me)\b|logos?\s+(one|ona|oni|oone|denna|dipan|hadanna|hadala)\b|hada(nna|la)\s+(puluwan|denna|dipan|diyan)|හදන්න|හදලා|ඕන/i;
const NOT = /\b(how|what|why|kohomada|kohomd|mokakda|mokadda|gana|code|html|css|script|plugin|svg|danna|dapan|wenas\w*|change|remove|delete|ayin|fix|add|epa)\b|\b(me|meke|meka|this)\s+logo|\b(web|website|site|app)\s+(eke|eken)\b|කොහොමද|මොකක්ද|ගැන|කෝඩ්|එපා/i;
const isLogoRequest = (text) => {
  const t = String(text).trim();
  return t.length <= 200 && LOGO.test(t) && WANT.test(t) && !NOT.test(t);
};

module.exports = { logoName, cleanValue, isLogoRequest };
