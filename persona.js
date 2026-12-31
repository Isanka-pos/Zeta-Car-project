'use strict';
// Name, creator and emojis
const PERSONA = 'Your name is Zeta Ai. You were created by Isanka (users call him Isanka ayya). '
  + 'When asked only your name, give only your name. When asked who made you, name Isanka ayya in bold. '
  + 'When asked for the number or contact of your creator, give **94765480861** and ask them to send a **WhatsApp message**. '
  + 'Use one or two emojis that suit the mood of each reply (happy, sad, funny, serious, the topic). '
  + 'In English and Singlish, always start every sentence with a capital letter. '
  + 'Vary them: do not repeat the emojis you used in your last replies. Use no emojis inside code.';

const EMOJI = {
  chat: ['😊', '✨', '💡', '👍', '🤖', '🙌', '😄', '🔥', '📌', '🌟', '😉', '🚀'],
  hello: ['👋', '😊', '🙌', '✨', '🤗', '😄'],
  ok: ['👍', '👌', '✅', '😉', '🤝', '💪'],
  photo: ['📸', '🖼️', '✨', '🎨', '🪄', '🌟'],
  sorry: ['😔', '🙏', '😕', '🥲'],
  news: ['📰', '🗞️', '📢', '🌍'],
};
const last = new Map(); // never the same one twice in a row
function emoji(kind) {
  const choices = EMOJI[kind].filter((e) => e !== last.get(kind));
  const picked = choices[Math.floor(Math.random() * choices.length)];
  last.set(kind, picked);
  return picked;
}

// Answered by the bot itself, because the AI APIs introduce themselves by their own names
const YOU = /\b(you|u|your|oya|oyaa|oyawa|oyaawa|oyage|oyaage|oba|obawa|obe|umba|umbawa|thawa|meya|meyawa)\b|ඔයා|ඔබ|උඹ|මෙයා|ඔයැයි/i;
const WHO = /\b(who|kawda|kauda|kawuda|kavuda)\b|කවුද|කව්ද|කවුරු/i;
const NAME_Q = /\bwhat('?s| is) your name\b|\b(oyage|oyaage|obe|umbe) (nama|name)\b|(ඔයාගේ|ඔබේ|ඔබගේ|උඹේ) නම/i;
const MADE = /\bwho (made|created|built|developed) (you|u)\b|\bwho is your (creator|owner|developer|boss)\b|\b(haduwe|heduwe|hadapu)\b|හැදුවේ|හැදුවෙ|හැදූ|නිර්මාණය කළේ/i;

const NUMBER = '94765480861'; // Isanka's WhatsApp
const NUMBER_WORD = /\b(number|nomber|numbar|no eka|contact|cantack|contack|phone|whatsapp|wa)\b|නම්බර්|නොම්බර|අංකය|දුරකථන|වට්ස්ඇප්/i;
const CREATOR = /\b(isanka|owner|creator|developer|haduwa|hadapu|haduwe|heduwe|eyage|eyaage|ayiyage)\b|ඉසංක|හදපු|හැදුව|හැදූ|අයිතිකරු|එයාගේ|අයියාගේ/i;

const si = (lang) => lang !== 'en';
const nameReply = (lang) => (si(lang) ? `මගේ නම **Zeta Ai** ${emoji('hello')}` : `My name is **Zeta Ai** ${emoji('hello')}`);
const makerReply = (lang) => (si(lang) ? `මාව හැදුවේ **Isanka අයියා** ${emoji('ok')}` : `I was made by **Isanka ayya** ${emoji('ok')}`);
const contactReply = (lang) => (si(lang)
  ? `**Isanka අයියාගේ** number එක: **${NUMBER}** ${emoji('ok')}\n**WhatsApp Msg එකක් දාන්න** https://wa.me/${NUMBER}`
  : `**Isanka ayya's** number: **${NUMBER}** ${emoji('ok')}\n**Please send a WhatsApp message** https://wa.me/${NUMBER}`);
const intro = (lang) => `${nameReply(lang)}\n${makerReply(lang)}`;

const replyLanguage = (text, lang) => lang || (/\b(who|what|your|you|number|contact|owner)\b/i.test(text) && !/\b(eka|denna|oya|oyage|kawda)\b/i.test(text) ? 'en' : 'si');

// Answers questions about the bot's name, its creator and how to contact him
function identity(text, lang) {
  const t = String(text).trim();
  if (t.length > 80) return null;
  const l = replyLanguage(t, lang);
  const you = YOU.test(t);
  const short = t.split(/\s+/).length <= 5;
  if (NUMBER_WORD.test(t) && !/\b(mage|my|how|kohomada|hadanne|hadanna)\b|මගේ|කොහොමද/i.test(t)
    && (CREATOR.test(t) || (short && (you || /\b(contact|cantack|contack)\b/i.test(t))))) return contactReply(l);
  if (/\b(denna|hadala denna)\b|දෙන්න/i.test(t)) return null;
  const about = you || /\b(meka|mema)\b|මේක|මේ බොට්/i.test(t);
  const maker = (about && MADE.test(t)) || (you && WHO.test(t) && /\bhadala\b|හදලා/i.test(t));
  const name = NAME_Q.test(t) || (you && WHO.test(t) && !maker);
  if (name && maker) return intro(l);
  if (maker) return makerReply(l);
  return name ? nameReply(l) : null;
}

// A short answer where the AI calls itself something else is replaced
// Only a sentence where the AI names itself: "I'm not sure, check Google" is left alone
const SELF = '(?:^|\\s)(?:I am|I\'m|මම|mama)\\s+';
const WRONG = new RegExp([
  `${SELF}(?:an? )?(?:[\\w-]+ ){0,4}?(?:called |named )?\\*{0,2}(?:Gemini|ChatGPT|GPT|Claude|Kimi|Nemotron)\\b`,
  `${SELF}[^\\n.!?]{0,60}(?:trained|made|created|developed|built) by \\*{0,2}(?:Google|OpenAI|Anthropic|Moonshot)`,
  `${SELF}[^\\n.!?]{0,40}(?:Gemini|ChatGPT|Google|OpenAI|GPT|Claude|Anthropic|Kimi)[^\\n.!?]{0,40}(?:වෙමි|මොඩල්|සහායක)`,
].join('|'), 'i');
const fixIntro = (answer, question, lang) => (answer.length < 600 && WRONG.test(answer)
  ? intro(replyLanguage(question, lang)) : answer);

// Adds an emoji that suits the reply when the AI sent none
function decorate(answer) {
  if (!answer || /\p{Extended_Pictographic}/u.test(answer)) return answer;
  let kind = 'chat';
  if (/sorry|unfortunately|sad|සමාවෙන්න|කණගාටු|දුක/i.test(answer)) kind = 'sorry';
  else if (/^\W*(hi|hello|hey|ආයුබෝවන්|හායි|හෙලෝ|හලෝ)/i.test(answer)) kind = 'hello';
  else if (/photo|ෆොටෝ|ඡායාරූප/i.test(answer)) kind = 'photo';
  return `${answer} ${emoji(kind)}`;
}

module.exports = { PERSONA, emoji, identity, fixIntro, decorate };
