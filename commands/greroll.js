const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'greroll',
  type: 'slash',
  data: {
    name: 'greroll',
    description: 'volver a sortear un ganador de un sorteo ya terminado (solo staff)',
    options: [
      {
        name: 'mensaje_id',
        description: 'ID del mensaje del sorteo',
        type: 3,
        required: true,
      },
      {
        name: 'participantes',
        description: 'IDs separados por coma (si el sorteo ya no está en memoria)',
        type: 3,
        required: false,
      },
    ],
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const messageId = interaction.options.getString('mensaje_id').trim();
    const manual = (interaction.options.getString('participantes') || '')
      .split(/[,\s]+/)
      .map((s) => s.replace(/[<@!>]/g, '').trim())
      .filter((s) => /^\d{17,20}$/.test(s));

    await interaction.deferReply({ ephemeral: true });

    // si el sorteo sigue en memoria, sacamos sus participantes
    const { giveaways, pickWinners } = require('../giveaway');
    const g = giveaways.get(messageId);
    const pool = g?.entries?.length ? g.entries : manual;

    if (!pool || pool.length === 0) {
      return interaction.editReply({
        content: 'no tengo participantes para ese sorteo. pásalos con la opción `participantes`.',
      });
    }

    const winner = pickWinners(pool, 1)[0];

    const embed = new EmbedBuilder()
      .setTitle('🎲 Nuevo ganador (reroll)')
      .setDescription(`🏆 <@${winner}>\n\n_Sorteo: ${messageId}_`)
      .setColor(0x57F287)
      .setTimestamp();

    await interaction.channel
      .send({ content: `<@${winner}>`, embeds: [embed], allowedMentions: { users: [winner] } })
      .catch(() => {});

    return interaction.editReply({ content: `nuevo ganador: <@${winner}>` });
  },
};
