const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

module.exports = {
  name: 'afk',
  aliases: ['ausente'],
  type: 'prefix',
  description: 'toggle AFK status and warn/mute people who mention you',
  async execute(msg, args, ctx) {
    const userId = msg.author.id;

    // borrar DM anterior si existe (no spamear)
    if (ctx.afkDmMessages.has(userId)) {
      try {
        const dm = await msg.author.createDM();
        const old = await dm.messages.fetch(ctx.afkDmMessages.get(userId));
        await old.delete();
      } catch {}
      ctx.afkDmMessages.delete(userId);
    }

    // guardar el guild donde se invocó (para cambiar apodo)
    ctx.afkGuilds.set(userId, msg.guild.id);

    const embed = new EmbedBuilder()
      .setTitle('AFK Status')
      .setDescription('Toggle your AFK status. While AFK, anyone who mentions you will be warned. Repeated mentions result in a mute. Your nickname will be updated with @afk.')
      .setColor(0x5865F2);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('afk_enable').setLabel('Enable').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('afk_disable').setLabel('Disable').setStyle(ButtonStyle.Danger),
    );

    let sent = null;
    try {
      const dm = await msg.author.createDM();
      sent = await dm.send({ embeds: [embed], components: [row] });
    } catch {
      const m = await msg.channel.send({ content: `${msg.author}`, embeds: [embed], components: [row] });
      setTimeout(() => m.delete().catch(() => {}), 15000);
      sent = m;
    }
    if (sent) ctx.afkDmMessages.set(userId, sent.id);

    try { await msg.delete(); } catch {}
    await ctx.logBot(msg.client, `AFK command used by ${msg.author.tag} (${userId}) in #${msg.channel.name}`);
  },
};
