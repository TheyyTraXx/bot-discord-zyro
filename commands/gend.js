const gw = require('../giveaway');

module.exports = {
  name: 'gend',
  type: 'slash',
  data: {
    name: 'gend',
    description: 'terminar un sorteo ahora mismo (solo staff)',
    options: [
      {
        name: 'mensaje_id',
        description: 'ID del mensaje del sorteo',
        type: 3,
        required: true,
      },
    ],
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const id = interaction.options.getString('mensaje_id').trim();
    const g = gw.giveaways.get(id);
    if (!g) {
      return interaction.reply({ content: 'no encuentro un sorteo activo con ese ID.', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });
    const winners = await gw.finishGiveaway(interaction.client, g);
    if (winners === null) {
      return interaction.editReply({ content: 'no pude terminar el sorteo (canal no encontrado).' });
    }
    if (winners.length === 0) {
      return interaction.editReply({ content: 'el sorteo terminó sin participantes.' });
    }
    return interaction.editReply({ content: `🎉 ganador(es): ${winners.map((w) => `<@${w}>`).join(', ')}` });
  },
};
