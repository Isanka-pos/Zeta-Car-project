'use strict';
// Decides what kind of task a message is, with patterns only: no extra AI call
const { isLogoRequest } = require('../logo');
const { wantsNewImage } = require('../intent');
const { codeModel } = require('../coder');

const HAS_IMAGE = /\b(this|my|attached|mage|me|meka)\b[^.?!\n]{0,20}\b(image|photo|picture|pic|screenshot|foto)\b|(මේ|මගේ)\s*(පින්තූර|ෆොටෝ|රූප)/i;
const LOOK_AT = /\b(analy[sz]e|describe|read|identify|explain|what|mokakda|mokadda|monawada|kiyanna|balanna|thiyenne)\b|මොකක්ද|මොනවද|කියන්න|විස්තර/i;
const DEBUG = /\b(debug|bug|stack ?trace|exception|traceback|[A-Z]\w*Error|error|not working|crash(es|ed|ing)?|wada karanne (na|naha)|weda na)\b|වැඩ කරන්නේ නෑ|දෝෂ/i;
const CODEISH = /```|\b(function|const|class|import|def|console\.log|npm|node|python|javascript|html|css|sql|api|server|code)\b|=>|[{};]\s*$|කෝඩ්/im;
const MATH = /\d\s*[-+*/^=×÷]\s*\(?\s*\d|\b(solve|equation|integral|derivative|probability|percentage|calculate|sum of|factorial)\b|√|ගණන් හද|සමීකරණ/i;
const TRANSLATE = /\btranslat\w*|\b(in|to) (english|sinhala|tamil)\b|\b(sinhalen|english walin)\b|පරිවර්තන|සිංහලට|ඉංග්‍රීසියට/i;
const SUMMARY = /\b(summar\w+|tl;?dr|shorten|key points|saranshaya)\b|සාරාංශ|කෙටියෙන්/i;
const DATA = /\b(csv|dataset|data analysis|analy[sz]e (this |the |these )?(data|numbers|sales)|average|median|trend)\b|දත්ත/i;
const DOC = /\b(document|pdf|article|report|contract|essay below|this text|following text)\b|ලේඛන/i;
const RESEARCH = /\b(latest|today'?s?|current|right now|search (the )?(web|internet)|research|price of|news)\b|අලුත්ම|පුවත්/i;
const CREATIVE = /\b(story|poem|lyrics|script for|slogan|caption|kavi|katha(wak|ak)|creative)\b|කවි|කතාවක්/i;
const REASON = /\b(why|compare|analy[sz]e|trade-?offs?|architecture|strategy|step by step|prove|pros and cons|design a system)\b|ඇයි|සසඳ/i;
const BIG = /\b(complete|full|professional|production|entire|advanced|sampurna)\b|සම්පූර්ණ/i;

function category(t) {
  if (HAS_IMAGE.test(t) && LOOK_AT.test(t) && !/https?:\/\//i.test(t)) return 'IMAGE_ANALYSIS';
  if (isLogoRequest(t) || wantsNewImage(t)) return 'IMAGE_GENERATION';
  if (DEBUG.test(t) && (CODEISH.test(t) || /\b(debug|bug|stack ?trace|exception|traceback|[A-Z]\w*Error)\b/.test(t))) return 'DEBUGGING';
  if (SUMMARY.test(t)) return 'SUMMARIZATION';
  if (TRANSLATE.test(t)) return 'TRANSLATION';
  if (codeModel(t) || /```/.test(t)) return 'CODING';
  if (DATA.test(t)) return 'DATA_ANALYSIS';
  if (MATH.test(t)) return 'MATHEMATICS';
  if (DOC.test(t) || t.length > 2500) return 'DOCUMENT_ANALYSIS';
  if (CREATIVE.test(t)) return 'CREATIVE_WRITING';
  if (RESEARCH.test(t)) return 'WEB_RESEARCH';
  if (REASON.test(t)) return 'COMPLEX_REASONING';
  return 'GENERAL_CHAT';
}

const HARD = ['DEBUGGING', 'COMPLEX_REASONING', 'DATA_ANALYSIS', 'DOCUMENT_ANALYSIS'];
const EASY = ['GENERAL_CHAT', 'MATHEMATICS', 'TRANSLATION'];

function classify(text) {
  const t = String(text).trim();
  const kind = category(t);
  let complexity = 'medium';
  if (HARD.includes(kind) || t.length > 800 || (kind === 'CODING' && BIG.test(t))) complexity = 'high';
  else if (EASY.includes(kind) && t.length <= 100) complexity = 'low';
  return { category: kind, complexity };
}

module.exports = { classify };
