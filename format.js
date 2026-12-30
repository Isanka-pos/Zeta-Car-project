'use strict';
// Turns the AI's markdown into Telegram HTML messages plus code files
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const EXT = { javascript: 'js', js: 'js', node: 'js', typescript: 'ts', ts: 'ts', jsx: 'jsx', tsx: 'tsx', python: 'py', py: 'py',
  html: 'html', css: 'css', json: 'json', java: 'java', kotlin: 'kt', php: 'php', c: 'c', cpp: 'cpp', 'c++': 'cpp', csharp: 'cs',
  'c#': 'cs', go: 'go', rust: 'rs', ruby: 'rb', swift: 'swift', dart: 'dart', sql: 'sql', bash: 'sh', sh: 'sh', shell: 'sh',
  xml: 'xml', yaml: 'yml', yml: 'yml', markdown: 'md', md: 'md' };

// Takes fenced code blocks out of the answer. One-line snippets (commands) stay in the chat.
function extract(answer) {
  const files = [];
  const used = new Set();
  const text = String(answer).replace(/^[ \t]*```([^\n]*)\n([\s\S]*?)(?:^[ \t]*```[ \t]*$|(?![\s\S]))/gm, (all, info, code) => {
    code = code.replace(/\s+$/, '');
    if (!code.includes('\n')) return '`' + code.trim() + '`';
    const [lang = '', given = ''] = info.trim().split(/\s+/);
    const ext = EXT[lang.toLowerCase()] || 'txt';
    let name = given.split(/[\\/]/).pop().replace(/[^\w.-]/g, '');
    if (!/\w\.\w+$/.test(name)) name = `code.${ext}`;
    const dot = name.lastIndexOf('.');
    const [base, end] = [name.slice(0, dot), name.slice(dot)];
    for (let i = 2; used.has(name); i++) name = `${base}_${i}${end}`;
    used.add(name);
    files.push({ name, code: code + '\n' });
    return ''; // the file itself is sent after the text
  });
  // Models sometimes write the old "[File: name]" mark themselves
  const clean = text.replace(/\[File:[^\]\n]*\]/gi, '').replace(/\n{3,}/g, '\n\n').trim();
  return { text: clean, files };
}

function format(part) {
  const kept = [];
  const keep = (html) => `\u0000${kept.push(html) - 1}\u0000`;
  return esc(part)
    .replace(/`([^`\n]+)`/g, (m, c) => keep(`<code>${c}</code>`)) // protect code from the rules below
    .replace(/\\\*/g, '*')
    .replace(/^#{1,6}[ \t]+(.+)$/gm, (m, t) => `**${t.replace(/\*\*/g, '')}**`)
    .replace(/^([ \t]*)[*-][ \t]+/gm, '$1• ')
    .replace(/\*\*(?=\S)([^\n]+?)\*\*/g, '<b>$1</b>')
    .replace(/\*\*/g, '') // drop any unmatched ** left over
    .replace(/^&gt; ?.*(?:\n&gt; ?.*)*/gm, (q) => `<blockquote>${q.replace(/^&gt; ?/gm, '')}</blockquote>`)
    .replace(/\u0000(\d+)\u0000/g, (m, i) => kept[i]);
}

module.exports = { extract, format };
