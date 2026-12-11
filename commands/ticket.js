const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

module.exports = {
  name: 'ticket',
  type: 'slash',
  data: {
    name: 'ticket',
    description: 'sistema de tickets',
    options: [
      {
        name: 'setup',
        description: 'publica el panel de tickets en el canal que elijas (o este)',
        type: 1,
        options: [
          {
            name: 'canal',
            description: 'canal donde va el panel (si no, se usa este)',
            type: 7, // channel
            channelTypes: [0], // GuildText
            required: false,
          },
        ],
      },
    ],
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });
    const canal = interaction.options.getChannel('canal') || interaction.channel;

    const embed = new EmbedBuilder()
      .setTitle('🎫 Support / Soporte')
      .setDescription(
        '**English:**\n' +
          'Open a ticket only if you need real help from staff.\n' +
          '**Do NOT create fake tickets or tickets with the intent to bother — you will be sanctioned.**\n' +
          'When you open one, explain your motive in detail: what you bought, your order/key, screenshots of the problem, etc.\n\n' +
          '**Español:**\n' +
          'Abre un ticket solo si necesitas ayuda real del staff.\n' +
          '**NO crees tickets falsos o con la intención de molestar — serás sancionado.**\n' +
          'Al abrirlo, explica tu motivo con detalle: qué compraste, tu pedido/key, capturas del problema, etc.'
      )
      .setColor(0x5865F2)
      .setFooter({ text: 'Buy · Support' })
      .setTimestamp();

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('open_ticket_buy').setLabel('Buy').setStyle(ButtonStyle.Success).setEmoji('🛒'),
      new ButtonBuilder().setCustomId('open_ticket_support').setLabel('Support').setStyle(ButtonStyle.Primary).setEmoji('🛠️'),
    );

    const panel = await canal.send({ embeds: [embed], components: [row] }).catch((err) => ({ _err: err }));
    if (!panel || panel._err) {
      const e = panel?._err;
      const motivo = e ? `(código ${e.code ?? '?'}: ${e.message})` : '(motivo desconocido)';
      return interaction.editReply({
        content:
          `⚠️ no pude publicar el panel en <#${canal.id}> ${motivo}.\n` +
          `Solución: permisos del canal → mi rol → **Enviar mensajes** activado (o quita el deny de @everyone).`,
      });
    }
    try { await panel.pin(); } catch {}
    return interaction.editReply({ content: `✅ panel de tickets publicado en <#${canal.id}>.` });
  },
};
