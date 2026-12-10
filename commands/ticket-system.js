const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

module.exports = {
  name: 'ticket-system',
  aliases: ['ticketsystem', 'ticketpanel'],
  type: 'prefix',
  description: 'post the ticket panel in this channel',
  adminOnly: true,
  async execute(msg, args, ctx) {
    if (!ctx.isAdmin(msg.member)) {
      try { await msg.delete(); } catch {}
      const m = await msg.channel.send('no permission.').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 4000);
      return;
    }
    try { await msg.delete(); } catch {}
    const embed = new EmbedBuilder()
      .setTitle('Support')
      .setDescription('For support of our products or Discord questions, open a ticket.')
      .setColor(0x5865F2);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('open_ticket').setLabel('Open Ticket').setStyle(ButtonStyle.Primary)
    );
    await msg.channel.send({ embeds: [embed], components: [row] });
  },
};
