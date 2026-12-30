'use strict';
// Owner-only commands. OWNER_ID in .env is the owner's Telegram ID.
const stats = require('./stats');
const { savedUsers } = require('./store');

const OWNER = Number((process.env.OWNER_ID || '8310781938').trim()) || 0;
const COMMANDS = [
  { command: 'admin', description: '👑 Owner menu' },
  { command: 'stats', description: '📊 Users සහ visits' },
  { command: 'users', description: '👥 User list' },
  { command: 'airate', description: '🤖 AI success rate' },
  { command: 'broadcast', description: '📢 හැමෝටම msg එකක්' },
];
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const html = { parse_mode: 'HTML' };
const rate = ({ ok = 0, fail = 0 }) => (ok + fail ? `${((ok / (ok + fail)) * 100).toFixed(1)}% (✅ ${ok} / ❌ ${fail})` : '-');
let sending = false;

// Users counted by the stats, plus older ones found in the saved chats
function everyone() {
  const list = stats.users();
  const known = new Set(list.map((u) => u.id));
  return [...list, ...savedUsers().filter((id) => !known.has(id)).map((id) => ({ id }))];
}

function setup(bot) {
  // Anyone else, or a group chat, gets no reply at all
  const own = (name, run) => bot.command(name, (ctx) => (OWNER && ctx.from?.id === OWNER && ctx.chat.type === 'private' ? run(ctx) : undefined));

  own('admin', (ctx) => ctx.reply(`👑 <b>Owner menu</b>\n\n${COMMANDS.slice(1).map((c) => `/${c.command} – ${c.description}`).join('\n')}`, html));

  own('stats', (ctx) => {
    const { total, visits, week } = stats.summary();
    const t = week[0];
    return ctx.reply(`📊 <b>Bot stats</b>\n\nමුළු users: <b>${total}</b>\nමුළු visits: <b>${visits}</b>\n\n<b>අද</b>\nUsers: ${t.users} (අලුත් ${t.new})\nVisits: ${t.visits}\nQuestions: ${t.questions}\nPhotos: ${t.photos}\nErrors: ${t.errors}\n\n<b>දවස් 7</b>\n${week.map((d) => `${d.date}: 👥 ${d.users} • 👆 ${d.visits}`).join('\n')}`, html);
  });

  // /users 2 shows the second page
  // A number is saved only when the user shares their own contact
  bot.command('number', (ctx) => (ctx.chat.type === 'private'
    ? ctx.reply('ඔයාගේ phone number එක bot owner එක්ක share කරන්න කැමති නම් විතරක් පහළ button එක ඔබන්න.',
      { reply_markup: { keyboard: [[{ text: '📱 මගේ number එක share කරන්න', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true } })
    : undefined));
  bot.on('message:contact', (ctx) => {
    const { contact } = ctx.message;
    if (ctx.chat.type !== 'private' || contact.user_id !== ctx.from.id) return undefined; // someone else's contact is not saved
    stats.detail(ctx.from.id, { phone: contact.phone_number });
    return ctx.reply('✅ ස්තූතියි, number එක save වුණා.', { reply_markup: { remove_keyboard: true } });
  });

  own('users', async (ctx) => {
    const all = everyone();
    const pages = Math.max(1, Math.ceil(all.length / 20));
    const page = Math.min(pages, Math.max(1, Number(ctx.match) || 1));
    const shown = all.slice((page - 1) * 20, page * 20);
    // Old users have no saved name yet, so Telegram is asked once
    await Promise.all(shown.filter((u) => !u.name).map(async (u) => {
      try {
        const c = await bot.api.getChat(u.id);
        const found = { name: [c.first_name, c.last_name].filter(Boolean).join(' '), username: c.username || '' };
        Object.assign(u, found);
        stats.detail(u.id, found);
      } catch { /* the user never started or has blocked the bot */ }
    }));
    const rows = shown.map((u, i) => `${(page - 1) * 20 + i + 1}. ${esc(u.name || '-')}${u.username ? ` @${u.username}` : ''}\n    <code>${u.id}</code> • visits ${u.visits || 0} • ${u.last || u.first || '-'}${u.phone ? `\n    📱 <code>${esc(u.phone)}</code>` : ''}`);
    return ctx.reply(`👥 <b>Users ${all.length}</b> (page ${page}/${pages})\n\n${rows.join('\n')}${page < pages ? `\n\nඊළඟ page: /users ${page + 1}` : ''}`, html);
  });

  own('airate', (ctx) => {
    const { all = {}, ...models } = stats.ai();
    const rows = Object.entries(models).map(([n, v]) => `• ${n}: ${rate(v)}`);
    return ctx.reply(`🤖 <b>AI success rate</b>\n\nමුළු: <b>${rate(all)}</b>\n\n${rows.join('\n') || 'තාම data නෑ.'}`, html);
  });

  own('broadcast', (ctx) => {
    const text = String(ctx.match).trim();
    if (!text) return ctx.reply('මෙහෙම යවන්න: /broadcast ඔයාගේ message එක');
    if (sending) return ctx.reply('කලින් broadcast එක තාම යනවා.');
    sending = true;
    // Not awaited, so the bot keeps answering while it sends
    (async () => {
      let ok = 0;
      let fail = 0;
      for (const { id } of everyone()) {
        try { await bot.api.sendMessage(id, text); ok++; } catch { fail++; }
        await new Promise((r) => setTimeout(r, 60));
      }
      await ctx.reply(`📢 යැව්වා: ${ok}, බැරි වුණා: ${fail}`);
    })().catch((e) => console.error('Broadcast failed:', e.message)).finally(() => { sending = false; });
    return ctx.reply('📢 යවනවා...');
  });
}

// The owner commands are listed in the owner's own chat menu only
async function menu(bot, normal) {
  if (!OWNER) return console.log('Owner commands are off. Set OWNER_ID in .env.');
  return bot.api.setMyCommands([...normal, ...COMMANDS], { scope: { type: 'chat', chat_id: OWNER } });
}

module.exports = { setup, menu };
