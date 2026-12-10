module.exports = {
  name: 'say',
  aliases: ['decir', 'hablar'],
  type: 'prefix',
  description: 'make the bot say something, optionally in another channel',
  adminOnly: true,
  async execute(msg, args, ctx) {
    if (!ctx.isAdmin(msg.member)) {
      try { await msg.delete(); } catch {}
      return;
    }

    // opcional: canal destino (#canal o id)
    let targetChannel = msg.channel;
    let text = args.join(' ').trim();
    const first = args[0] || '';
    const chanMatch = first.match(/^<#(\d+)>$/);
    if (chanMatch) {
      const ch = msg.guild.channels.cache.get(chanMatch[1]);
      if (ch && ch.isTextBased()) {
        targetChannel = ch;
        text = args.slice(1).join(' ').trim();
      }
    } else if (/^\d{17,20}$/.test(first)) {
      const ch = msg.guild.channels.cache.get(first);
      if (ch && ch.isTextBased()) {
        targetChannel = ch;
        text = args.slice(1).join(' ').trim();
      }
    }

    if (!text) {
      try { await msg.author.send('usage: `!say <message>` or `!say #channel <message>`'); } catch {}
      try { await msg.delete(); } catch {}
      return;
    }

    try {
      await targetChannel.send(text);
    } catch (err) {
      try { await msg.author.send(`failed to send: ${err.message}`); } catch {}
    }
    try { await msg.delete(); } catch {}
    await ctx.logBot(msg.client, `Say command by ${msg.author.tag} in #${msg.channel.name} -> #${targetChannel.name}: ${text.slice(0, 80)}`);
  },
};
