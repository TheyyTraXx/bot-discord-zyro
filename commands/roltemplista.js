const { EmbedBuilder } = require('discord.js');
const rt = require('../roletemp');

module.exports = {
  name: 'roltemplista',
  type: 'slash',
  data: {
    name: 'roltemplista',
    description: 'ver los roles temporales activos (solo staff)',
    options: [
      {
        name: 'usuario',
        description: 'filtrar por usuario (opcional)',
        type: 6,
        required: false,
      },
    ],
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const filterUser = interaction.options.getUser('usuario');
    const list = rt
      .listFor(interaction.guild.id, filterUser?.id)
      .sort((a, b) => a.expiresAt - b.expiresAt);

    if (list.length === 0) {
      return interaction.reply({
        content: filterUser
          ? `${filterUser} no tiene roles temporales activos.`
          : 'no hay roles temporales activos.',
        ephemeral: true,
      });
    }

    const lines = list.slice(0, 20).map((t) => {
      const expired = t.expiresAt <= Date.now();
      return (
        `• <@${t.userId}> → <@&${t.roleId}>\n` +
        `  ${expired ? '**vencido, se retira en breve**' : `se retira ${rt.fmtRelative(t.expiresAt)}`}`
      );
    });

    const embed = new EmbedBuilder()
      .setTitle('⏳ Roles temporales activos')
      .setDescription(lines.join('\n'))
      .setColor(0x5865F2)
      .setFooter({ text: `${list.length} rol(es) temporal(es)` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
