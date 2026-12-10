const { ChannelType } = require('discord.js');

const TICKET_CATEGORY_ID = '1455370729020199033';

module.exports = {
  name: 'rename',
  aliases: ['renombrar'],
  type: 'prefix',
  description: 'rename a channel in the ticket category',
  async execute(msg, args, ctx) {
    if (!ctx.isAdmin(msg.member)) {
      try { await msg.delete(); } catch {}
      const m = await msg.channel.send('no permission.').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 4000);
      return;
    }

    const newName = args.join(' ').trim();

    // only channels inside the ticket category
    if (msg.channel.parentId !== TICKET_CATEGORY_ID) {
      const m = await msg.channel
        .send(`this command only works in channels inside the ticket category (<#${TICKET_CATEGORY_ID}>).`)
        .catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 6000);
      try { await msg.delete(); } catch {}
      return;
    }

    if (!newName) {
      const m = await msg.channel.send('usage: `!rename <new name>`').catch(() => null);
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

    const oldName = msg.channel.name;
    try {
      await msg.channel.setName(newName.slice(0, 100), `renamed by ${msg.author.tag}`);
    } catch (err) {
      console.error('rename failed:', err.message);
      const m = await msg.channel.send(`failed to rename: \`${err.message}\``).catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 6000);
      try { await msg.delete(); } catch {}
      return;
    }

    try { await msg.delete(); } catch {}
    await ctx.logBot(msg.client, `Rename by ${msg.author.tag} (${msg.author.id}) in #${oldName} -> "${newName}"`);
  },
};
