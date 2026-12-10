const { EmbedBuilder } = require('discord.js');
const antiraid = require('../antiraid');

module.exports = {
  name: 'raidstatus',
  type: 'slash',
  data: {
    name: 'raidstatus',
    description: 'ver el estado del anti-raid (solo staff)',
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const st = antiraid.status();
    const embed = new EmbedBuilder()
      .setTitle('🛡️ Estado anti-raid')
      .setColor(st.active ? 0xED4245 : 0x57F287)
      .addFields(
        { name: 'Modo', value: st.active ? '🚨 **ACTIVO** (bloqueo)' : '✅ Normal', inline: true },
        { name: 'Entradas recientes', value: `${st.recent} / ${st.threshold}`, inline: true },
        { name: 'Ventana', value: `${st.windowSec} s`, inline: true },
        {
          name: 'Regla',
          value: `${st.threshold} entradas en menos de ${st.windowSec} s → bloqueo automático`,
        }
      )
      .setFooter({ text: st.active ? `Activo desde ${new Date(st.since).toLocaleString('es-ES')}` : 'Sin incidencias' })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
