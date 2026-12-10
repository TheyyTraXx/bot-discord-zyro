const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'roles',
  type: 'slash',
  data: {
    name: 'roles',
    description: 'ver qué roles se pueden asignar con /roltemp (solo staff)',
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const me = interaction.guild.members.me;
    const myTop = me.roles.highest.position;

    const roles = [...interaction.guild.roles.cache.values()]
      .filter((r) => r.id !== interaction.guild.id)
      .sort((a, b) => b.position - a.position);

    const ok = [];
    const no = [];

    for (const r of roles) {
      // los roles de integracion se intentan igual: algunos (como el de Booster
      // del servidor) si se pueden asignar. Solo marcamos como imposible lo que
      // esta por encima de mi rol.
      if (r.position >= myTop) {
        no.push(`~~${r.name}~~ — por encima de mí`);
      } else if (r.managed) {
        ok.push(`⚠️ ${r.name} _(integración, puede fallar)_`);
      } else {
        ok.push(`✅ ${r.name}`);
      }
    }

    const chunk = (arr, n) => {
      const out = [];
      for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n).join('\n'));
      return out.join('\n').slice(0, 1024) || '—';
    };

    const embed = new EmbedBuilder()
      .setTitle('🎭 Roles asignables')
      .setColor(0x57F287)
      .addFields(
        { name: `✅ Se pueden usar con /roltemp (${ok.length})`, value: chunk(ok, 15) },
        { name: `❌ No se pueden (${no.length})`, value: chunk(no, 15) }
      )
      .setFooter({ text: `Mi rol más alto: ${me.roles.highest.name}` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
