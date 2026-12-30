'use strict';
// Tools the AI chooses by itself, from ordinary messages (no commands)
const { InputFile } = require('grammy');
const { SavedMap } = require('./store');
const supun = require('./supun');
const { emoji } = require('./persona');

const lastAnswer = new SavedMap('answers'); // key -> the last text answer, for "read that to me"

const TOOL_RULE = 'You also have these tools. To use one, reply with only the tag and nothing else, not even an emoji. '
  + 'Voice: when the user wants to hear something, reply [VOICE: the words to speak]. If the user gave the words, copy exactly those words: never add, drop, translate or answer them. Only write Singlish in Sinhala script. This overrides the reply language. '
  + 'To read your previous answer aloud, reply [VOICE]. '
  + 'You cannot upload files or make download links for them, and you cannot hear voice messages. You can read and change code files the user sends. '
  + 'Website tools: to check whether a site works reply [SITECHECK: address], for its DNS records [DNS: domain], '
  + 'for a picture of the page [SCREENSHOT: address]. '
  + 'More link tools, used the same way with the address: [FB: link] downloads a Facebook video, [WACHANNEL: link] shows a WhatsApp channel, '
  + '[YTTHUMB: link], [YTCOPY: link] copyright check, [YTMONEY: link] monetization check, [YTCHANNEL: link], '
  + '[SUBDOMAIN: domain], [CLONE: link] copies a website\'s front-end as a zip. You cannot look up people by phone number. '
  + 'Code: when the user wants a website, plugin, script, bot or app written, in any wording, reply [CODE]. '
  + 'Use a tool only when the user asks for that result now, not when they ask how it is done or want code.';

// Only a reply that starts with a tag is a tool call
function toolCall(text) {
  // Models often put an emoji or a line of chat before the tag
  const m = String(text).trim().match(/(?:^|\n)[^\w\u0D80-\u0DFF\[\n]*\[(VOICE|CODE|SITECHECK|DNS|SCREENSHOT|FB|WACHANNEL|YTTHUMB|YTCOPY|YTMONEY|YTCHANNEL|SUBDOMAIN|CLONE)(?::\s*([\s\S]*))?\]/);
  return m ? { name: m[1], value: (m[2] || '').trim() } : null;
}

const si = (lang) => lang !== 'en';
const sorry = (ctx, lang, reply) => ctx.reply(`${si(lang) ? 'සමාවෙන්න, ඒක දැන් කරන්න බැරි වුණා. ටිකකින් ආයෙ අහන්න.'
  : 'Sorry, I could not do that right now. Please try again shortly.'} ${emoji('sorry')}`, reply).catch(() => {});

function busyWith(ctx, action) {
  const send = () => ctx.replyWithChatAction(action).catch(() => {});
  send();
  const timer = setInterval(send, 4500);
  return () => clearInterval(timer);
}

async function runTool(ctx, { name, value }, { key, reply, lang }) {
  const stop = busyWith(ctx, 'record_voice');
  try {
    const text = value || lastAnswer.get(key);
    if (!text) return await ctx.reply(si(lang) ? 'Voice එකෙන් කියන්න ඕන මොකක්ද?' : 'What should I say?', reply);
    await ctx.replyWithVoice(new InputFile(await supun.voice(text), 'zeta.mp3'), reply);
    lastAnswer.set(key, text); // "say it again" repeats this
  } catch (e) {
    console.error(`${name} failed:`, e.response?.status || '', e.message);
    await sorry(ctx, lang, reply);
  } finally {
    stop();
  }
}

module.exports = { TOOL_RULE, toolCall, runTool, lastAnswer };
