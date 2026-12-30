'use strict';
// Code requests go to a chosen model: Claude writes code, Kimi does the good-looking web designs
const NOUN = /\b(api ?site|api ?web\w*|web ?ek\w*|web ?sites?|web ?pages?|web|site|game|landing page|portfolio|plugins?|html|css|scripts?|bot|app|code|coding)\b|වෙබ්|සයිට්|ප්ලගින්|කෝඩ්/i;
const WEB = /\b(web ?ek\w*|web ?sites?|web ?pages?|web|site|landing page|portfolio|html|css)\b|වෙබ්|සයිට්/i;
const MAKE = /\b(hada\w*|hadpn|hdnn|hdla|(?<!\b(?:the|best|which|this|that|no|every|any|a|good) )one|hadanna|hadanawa|make|create|build|write|develop|design|liyala|liyanna|ona|oni|oone|denna|dipan|diyan|karala|karanna|need|want|give)\b|හද|ලිය|ඕන|දෙන්න|කරන්න/i;
const PRETTY = /\b(lassana\w*|beautiful|pretty|design|modern|stylish|attractive|animation|ui)\b|ලස්සන/i;
const EDIT = /\b(api|dapan|danna|hadanna|hadala|wenas\w*|change|add|fix|update|error|bug|colou?r|button|section|page|code|lassana\w*|design|beautiful|modern|animation)\b|වෙනස්|එකතු|පාට|ලස්සන|කෝඩ්/i;
const HOW = /\b(what is|what's|mokakda|mokadda|meaning|explain|pahadili)\b|මොකක්ද|මොකද්ද|පැහැදිලි/i;
const OTHER = /\b(photo|foto|image|pic|picture|logo|wallpaper|letter|liyuma|voice|news|link ekak|upload|qr)\b|ෆොටෝ|පින්තූර|ලියුම|පුවත්/i;

const KEEP = 30 * 60 * 1000;

// Returns 'claude', 'kimi' or null (an ordinary message). last: the code made a moment ago
function codeModel(text, last) {
  const t = String(text).trim();
  if (HOW.test(t)) return null;
  const web = WEB.test(t);
  if (NOUN.test(t) && (MAKE.test(t) || PRETTY.test(t))) return web && !/plugin|ප්ලගින්/i.test(t) ? (PRETTY.test(t) ? 'kimi' : 'deepseek') : 'claude';
  // A change to the code made a moment ago, such as "color eka wenas karanna"
  if (last && Date.now() - last.at < KEEP && !OTHER.test(t) && EDIT.test(t)) return PRETTY.test(t) ? 'kimi' : last.model;
  return null;
}

const RULE = 'You are an expert developer. Write the code now. Never reply with only a description, a feature list, '
  + 'questions or a request to log in. For a website, give one self-contained index.html with its CSS and JavaScript inside, '
  + 'using CSS, SVG or emoji for pictures so nothing has to be generated or downloaded. Keep it compact enough to finish. Give complete working code, never fragments or placeholders. '
  + 'Put each file in its own fenced code block with the language and file name on the opening line, for example: ```html index.html '
  + 'For an API website or server, give every file needed to run it (server file, package.json with all used packages, README), '
  + 'validate inputs, handle errors with try/catch and read secret keys from environment variables. '
  + 'When the user gives a file, keep its exact file name and return the whole file. '
  + 'Keep the explanation short, in the language the user writes in. When changing earlier code, give the whole changed files.';

const STYLE = ' Make the design beautiful and modern: responsive layout, a matching colour palette, good typography and spacing, smooth hover effects.';

// Models do not always fence their code properly, so it is repaired before files are made
function repair(answer) {
  const text = String(answer).replace(/([^\n \t`])[ \t]*(```[a-z]+[^\n`]*\n)/gi, '$1\n$2');
  if (text.includes('```')) return text;
  return text.replace(/(<!doctype html|<html[\s>])[\s\S]*?(<\/html>|$(?![\s\S]))/i, (page) => `\n\`\`\`html index.html\n${page}\n\`\`\`\n`);
}

// Cut-off answers leave a fence open or a page without its end
const finished = (text, files) => (text.match(/^[ \t]*```/gm) || []).length % 2 === 0
  && files.every((f) => !/\.html$/.test(f.name) || !/<html[\s>]/i.test(f.code) || /<\/html>/i.test(f.code));

// Text files the bot can read and change
const CODE_FILE = /\.(js|cjs|mjs|ts|jsx|tsx|py|html|css|json|php|java|kt|c|cpp|cs|go|rb|sh|sql|md|txt)$/i;
// Plain Node scripts are parsed (never run) so broken code is not sent as finished
function parses({ name, code }) {
  if (/\.json$/i.test(name)) { try { JSON.parse(code); return true; } catch { return false; } }
  // Plain scripts inside a page are checked too
  if (/\.html?$/i.test(name)) {
    return [...code.matchAll(/<script(?![^>]*\b(?:src|type)=)[^>]*>([\s\S]*?)<\/script>/gi)].every((m) => parses({ name: 'page.js', code: m[1] }));
  }
  if (!/\.c?js$/i.test(name) || /^\s*(import|export)\s/m.test(code)) return true;
  try { new (require('vm').Script)(`(async function () {\n${code.replace(/^#!.*/, '')}\n})`); return true; } catch { return false; }
}

const pretty = (t) => PRETTY.test(t);

module.exports = { HOW, CODE_FILE, parses, codeModel, repair, finished, pretty, RULE, STYLE };
