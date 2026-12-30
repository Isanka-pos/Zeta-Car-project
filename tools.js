'use strict';
// Tools the AI chooses by itself, from ordinary messages
const TOOL_RULE = 'You also have these tools. To use one, reply with only the tag and nothing else, not even an emoji. '
  + 'Voice: when the user wants to hear something, reply [VOICE: the words to speak]. If the user gave the words, copy exactly those words: never add, drop, translate or answer them. Only write Singlish in Sinhala script. This overrides the reply language. '
  + 'To read your previous answer aloud, reply [VOICE]. '
  + 'You cannot receive files or photos, make download links, or hear voice messages. To change code, ask the user to paste it as text. '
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
  const m = String(text).trim().match(/(?:^|\n)[^\w\u0D80-\u0DFF\[\n]*\[(VOICE|CODE|LOGO|IMAGE|NEWS|SITECHECK|DNS|SCREENSHOT|FB|WACHANNEL|YTTHUMB|YTCOPY|YTMONEY|YTCHANNEL|SUBDOMAIN|CLONE)(?::\s*([\s\S]*))?\]/);
  return m ? { name: m[1], value: (m[2] || '').trim() } : null;
}

const ROUTER_RULE = 'First understand what the user wants, in English, Sinhala or Singlish, using the conversation so far. '
  + 'You cannot make pictures, logos or news yourself, so hand those to a tool: reply with only the tag. '
  + 'Logo: [LOGO: only the brand name to show, never the request sentence; for "zeta logo ekak hadala denna" reply [LOGO: Zeta]]. If no name is known, ask for it. '
  + 'Picture: [IMAGE: a clear English description of the picture]. News: [NEWS: si] or [NEWS: en]. '
  + 'Never write a tool result yourself. For ordinary questions, just answer. ';

module.exports = { ROUTER_RULE, TOOL_RULE, toolCall };
