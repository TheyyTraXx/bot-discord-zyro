const TICKET_CATEGORY_ID = '1455370729020199033';
const BASE_NAME = 'posible-comprador';

module.exports = {
  name: 'posible',
  aliases: ['posiblecomprador'],
  type: 'prefix',
  description: 'rename the channel to posible-comprador(n) with an auto-incrementing number',
  async execute(msg, args, ctx) {
    if (!ctx.isAdmin(msg.member)) {
      try { await msg.delete(); } catch {}
      const m = await msg.channel.send('no permission.').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 4000);
      return;
    }

    if (msg.channel.parentId !== TICKET_CATEGORY_ID) {
      const m = await msg.channel
        .send(`this command only works in channels inside the ticket category (<#${TICKET_CATEGORY_ID}>).`)
        .catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 6000);
      try { await msg.delete(); } catch {}
      return;
    }

    const me = msg.guild.members.me;
    if (!msg.channel.permissionsFor(me)?.has('ManageChannels')) {
      const m = await msg.channel.send('i need the **Manage Channels** permission to rename this channel.').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 6000);
      try { await msg.delete(); } catch {}
      return;
    }

    // find the lowest free number: any existing channel named base or base(n)
    const escaped = BASE_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exact = new RegExp(`^${escaped}$`);
    const numbered = new RegExp(`^${escaped}\\((\\d+)\\)$`);

    let n = 0;
    for (const ch of msg.guild.channels.cache.values()) {
      if (ch.id === msg.channel.id) continue;
      if (ch.parentId !== TICKET_CATEGORY_ID) continue;
      if (exact.test(ch.name)) { if (n < 1) n = 1; continue; }
      const match = ch.name.match(numbered);
      if (match) {
        const val = Number(match[1]);
        if (val > n) n = val;
      }
    }

    // reuse the current number if this channel already is a posible-comprador
    const currentMatch = msg.channel.name.match(numbered);
    const next = currentMatch ? Number(currentMatch[1]) : n + 1;

    const oldName = msg.channel.name;
    try {
      await msg.channel.setName(`${BASE_NAME}(${next})`.slice(0, 100), `posible comprador #${next} by ${msg.author.tag}`);
    } catch (err) {
      console.error('posible rename failed:', err.message);
      const m = await msg.channel.send(`failed to rename: \`${err.message}\``).catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 6000);
      try { await msg.delete(); } catch {}
      return;
    }

    try { await msg.delete(); } catch {}
    await ctx.logBot(msg.client, `Posible comprador by ${msg.author.tag} (${msg.author.id}) in #${oldName} -> "${BASE_NAME}(${next})"`);
  },
};
