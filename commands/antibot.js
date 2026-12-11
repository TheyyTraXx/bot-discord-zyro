const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'antibot',
  type: 'slash',
  data: {
    name: 'antibot',
    description: 'anti-bots: protege canales contra bots y usuarios',
    options: [
      {
        name: 'setup',
        description: 'activa el anti-bot en el canal que elijas (o este)',
        type: 1,
        options: [
          {
            name: 'canal',
            description: 'canal a proteger (si no, se usa este)',
            type: 7, // channel
            channelTypes: [0], // GuildText
            required: false,
          },
        ],
      },
      {
        name: 'off',
        description: 'desactiva el anti-bot en el canal que elijas (o este)',
        type: 1,
        options: [
          {
            name: 'canal',
            description: 'canal a liberar (si no, se usa este)',
            type: 7,
            channelTypes: [0],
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

    const sub = interaction.options.getSubcommand();
    const canal = interaction.options.getChannel('canal') || interaction.channel;
    const { antiBotChannels, saveAntiBotChannels } = ctx;

    if (sub === 'setup') {
      if (antiBotChannels.has(canal.id)) {
        return interaction.reply({ content: `⚠️ el anti-bot ya está activo en <#${canal.id}>.`, ephemeral: true });
      }
      antiBotChannels.add(canal.id);
      saveAntiBotChannels();

      // mensaje visible en el canal protegido (como el de la trampa original)
      const warn = await canal
        .send('⚠️ **Do not write in this channel.** Any message sent here will be automatically deleted and the user will be muted for 10 minutes.')
        .catch(() => null);
      if (warn) { try { await warn.pin(); } catch {} }

      const embed = new EmbedBuilder()
        .setTitle('🛡️ Anti-bot activado')
        .setDescription(
          `Canal protegido: <#${canal.id}>\n\n` +
            `**Qué hace:** cualquier mensaje escrito ahí se borra al instante y el autor recibe **mute de 10 minutos**. Los administradores son inmunes.\n\n` +
            `Canales protegidos ahora: **${antiBotChannels.size}**`
        )
        .setColor(0x57F287)
        .setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // off
    if (!antiBotChannels.has(canal.id)) {
      return interaction.reply({ content: `⚠️ el anti-bot no está activo en <#${canal.id}>.`, ephemeral: true });
    }
    if (canal.id === '1561728141808893962') {
      return interaction.reply({ content: '⚠️ ese es el canal trampa original y no se puede liberar.', ephemeral: true });
    }
    antiBotChannels.delete(canal.id);
    saveAntiBotChannels();
    const embed = new EmbedBuilder()
      .setTitle('🛡️ Anti-bot desactivado')
      .setDescription(`Canal liberado: <#${canal.id}>\nCanales protegidos ahora: **${antiBotChannels.size}**`)
      .setColor(0xED4245)
      .setTimestamp();
    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
