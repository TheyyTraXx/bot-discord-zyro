const { EmbedBuilder } = require('discord.js');
const levels = require('../levels');

module.exports = {
  name: 'levelreward',
  type: 'slash',
  data: {
    name: 'levelreward',
    description: 'entregar la recompensa del nivel 10 a un usuario (solo staff)',
    options: [
      {
        name: 'usuario',
        description: 'usuario que reclama la recompensa',
        type: 6,
        required: true,
      },
    ],
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const target = interaction.options.getUser('usuario');
    const user = levels.getUser(target.id);
    const p = levels.progress(user);

    if (p.current < levels.REWARD_LEVEL) {
      return interaction.reply({
        content: `<@${target.id}> está en nivel **${p.current}**, le faltan **${levels.REWARD_LEVEL - p.current}** niveles para la recompensa.`,
        ephemeral: true,
      });
    }

    if (user.rewardClaimed) {
      return interaction.reply({
        content: `⚠️ <@${target.id}> ya reclamó la recompensa${user.rewardedAt ? ` el <t:${Math.floor(user.rewardedAt / 1000)}:d>` : ''}.`,
        ephemeral: true,
      });
    }

    levels.claimReward(target.id);

    const embed = new EmbedBuilder()
      .setTitle('🎁 Recompensa entregada')
      .setDescription(
        `<@${target.id}> ha alcanzado el **nivel ${p.current}**.\n\n` +
          `**Recompensa:** 2 semanas de key del producto\n` +
          `**Entregado por:** ${interaction.user}`
      )
      .setColor(0x57F287)
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });

    await ctx.logBot(
      interaction.client,
      `Recompensa de nivel entregada a ${target.tag} (${target.id}) por ${interaction.user.tag} — nivel ${p.current}, ${user.xp} XP`
    );

    // aviso por DM al usuario
    await target
      .send(`🎁 ¡Enhorabuena! Has alcanzado el **nivel ${p.current}** y has ganado **2 semanas de key**. Contacta con el staff para recibirla.`)
      .catch(() => {});
  },
};
