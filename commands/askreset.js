const { clearHistory } = require('../ai');

module.exports = {
  name: 'askreset',
  type: 'slash',
  data: {
    name: 'askreset',
    description: 'clear the assistant conversation memory (support team only)',
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({
        content: 'este comando es solo para el equipo de soporte.',
        ephemeral: true,
      });
    }
    clearHistory(interaction.user.id);
    return interaction.reply({ content: '🧹 memoria de la conversación borrada.', ephemeral: true });
  },
};
