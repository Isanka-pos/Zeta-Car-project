'use strict';
// Singlish detection and the bot's own messages in the chosen language
const SINGLISH = /\b(kohomada|kohomd|mokada|mokakda|mokadda|monawada|oya|oyata|oyage|mama|mata|mage|karanna|karala|krnna|puluwan|puluwanda|ithin|nadda|thiyenawa|thiyenawada|thiye|kiyanna|denna|ekak|machan|neda|hari|naha|ayubowan)\b/i;
const isSinglish = (t) => !/[\u0D80-\u0DFF]/.test(t) && SINGLISH.test(t);

// A short message that only chooses a language
function chosenLanguage(text) {
  const t = String(text).trim().toLowerCase().replace(/[.!]+$/, '');
  const m = t.match(/^(sinhala|sinhalen|sinhalenma|සිංහල|සිංහලෙන්|english|englishwalin|ingirisi)(\s+(walin|walinma|eken|in|please|pls|katha|karanna|karamu|kiyanna|ona))*$/);
  if (!m) return null;
  return /^(sinhal|සිංහල)/.test(m[1]) ? 'si' : 'en';
}

const RULES = {
  si: 'The user chose Sinhala. Always reply in Sinhala script, even when they type in Singlish or English.',
  en: 'The user chose English. Always reply in simple English, even when they type in Singlish or Sinhala.',
};

const TEXT = {
  en: {
    sendPhoto: 'Sure, I can do that. Please <b>send the photo</b>.',
    working: 'I am working on your photo. This can take a minute or two.',
    done: '<b>Here is your improved photo.</b>',
    offer: 'I got your photo. Shall I <b>improve its quality</b>?',
    button: 'Improve quality',
    wait: 'Please wait until your previous photo is finished.',
    tooBig: 'This image is too large. Please send one under <b>10 MB</b>.',
    failed: 'Sorry, I could not improve this photo. Please try again shortly.',
  },
  si: {
    sendPhoto: 'හරි, මට ඒක කරලා දෙන්න පුළුවන්. <b>ෆොටෝ එක එවන්න.</b>',
    working: 'ඔයාගේ ෆොටෝ එක හදමින් ඉන්නවා. විනාඩියක් දෙකක් යයි.',
    done: '<b>මෙන්න ඔයාගේ quality කරපු ෆොටෝ එක.</b>',
    offer: 'ෆොටෝ එක ලැබුණා. මම එකේ <b>quality එක වැඩි කරලා</b> දෙන්නද?',
    button: 'Quality වැඩි කරන්න',
    wait: 'කලින් ෆොටෝ එක ඉවර වෙනකම් පොඩ්ඩක් ඉන්න.',
    tooBig: 'මේ ෆොටෝ එක ලොකු වැඩියි. <b>10 MB</b> ට අඩු එකක් එවන්න.',
    failed: 'සමාවෙන්න, මේ ෆොටෝ එක හදන්න බැරි වුණා. ටිකකින් ආයෙ උත්සාහ කරන්න.',
  },
};

module.exports = { isSinglish, chosenLanguage, RULES, TEXT };
