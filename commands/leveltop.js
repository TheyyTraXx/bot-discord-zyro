const { EmbedBuilder } = require('discord.js');
const levels = require('../levels');

module.exports = {
  name: 'leveltop',
  type: 'slash',
  data: {
    name: 'leveltop',
    description: 'ranking de los usuarios con más nivel',
  },
  async execute(interaction, ctx) {
    await interaction.deferReply();

    const top = levels.leaderboard(10);
    if (top.length === 0) {
      return interaction.editReply({ content: 'todavía no hay actividad registrada.' });
    }

    const medals = ['🥇', '🥈', '🥉'];
    const lines = await Promise.all(
      top.map(async (u, i) => {
        const member = await interaction.guild.members.fetch(u.id).catch(() => null);
        const name = member ? member.displayName : `usuario ${u.id}`;
        const pos = medals[i] || `\`${String(i + 1).padStart(2, ' ')}\``;
        return `${pos} **${name}** — nivel **${u.level}** · ${u.xp} XP · ${u.messages} msgs`;
      })
    );

    const embed = new EmbedBuilder()
      .setTitle('🏆 Ranking de nivel')
      .setDescription(lines.join('\n'))
      .setColor(0xF1C40F)
      .setFooter({ text: `Máximo ${levels.RATE_LIMIT} msgs/min con XP · recompensa al nivel ${levels.REWARD_LEVEL}` })
      .setTimestamp();

    return interaction.editReply({ embeds: [embed] });
  },
};
