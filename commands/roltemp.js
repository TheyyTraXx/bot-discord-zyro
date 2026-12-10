const { EmbedBuilder } = require('discord.js');
const rt = require('../roletemp');

module.exports = {
  name: 'roltemp',
  type: 'slash',
  data: {
    name: 'roltemp',
    description: 'dar un rol a alguien durante un tiempo (solo staff)',
    options: [
      {
        name: 'usuario',
        description: 'a quién dar el rol',
        type: 6,
        required: true,
      },
      {
        name: 'rol',
        description: 'rol que se dará temporalmente',
        type: 8,
        required: true,
      },
      {
        name: 'duracion',
        description: 'cuánto dura (ej: 30m, 2h, 7d, 1h30m, o minutos si pones solo un número)',
        type: 3,
        required: true,
      },
    ],
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const user = interaction.options.getUser('usuario');
    const role = interaction.options.getRole('rol');
    const durRaw = interaction.options.getString('duracion');

    const durationMs = rt.parseDuration(durRaw);
    if (!durationMs) {
      return interaction.reply({
        content: 'duración no válida. usa por ejemplo: `30m`, `2h`, `7d`, `1h30m` o un número (minutos).',
        ephemeral: true,
      });
    }
    if (durationMs < 30000) {
      return interaction.reply({ content: 'la duración mínima es de 30 segundos.', ephemeral: true });
    }
    if (durationMs > 365 * 86400000) {
      return interaction.reply({ content: 'la duración máxima es de 365 días.', ephemeral: true });
    }

    // NO bloqueamos role.managed: Discord rechaza por si mismo los roles que
    // de verdad no se pueden tocar, pero otros como el rol de Booster del
    // servidor SI se pueden asignar. Intentamos siempre y, si falla, abajo
    // se muestra el error real de Discord.
    if (role.id === interaction.guild.id) {
      return interaction.reply({ content: 'no puedes usar @everyone.', ephemeral: true });
    }

    // el rol del bot debe estar por encima
    const me = interaction.guild.members.me;
    if (role.position >= me.roles.highest.position) {
      return interaction.reply({
        content: `no puedo dar <@&${role.id}>: está por encima de mi rol más alto ("${me.roles.highest.name}"). Sube mi rol en la jerarquía.`,
        ephemeral: true,
      });
    }

    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (!member) {
      return interaction.reply({ content: 'ese usuario no está en el servidor.', ephemeral: true });
    }

    if (member.roles.cache.has(role.id)) {
      return interaction.reply({
        content: `${user} ya tiene <@&${role.id}>. No se ha cambiado nada.`,
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });

    // dar el rol
    try {
      await member.roles.add(role.id, `rol temporal (${durRaw}) por ${interaction.user.tag}`);
    } catch (err) {
      console.error('roltemp add failed:', err.message);
      return interaction.editReply({
        content:
          `❌ **No pude dar el rol <@&${role.id}>**\n` +
          `Error de Discord: \`${err.message}\`\n\n` +
          `**Causas habituales:**\n` +
          `• Mi rol está por debajo del rol que intentas dar → súbeme en la jerarquía\n` +
          `• Es un rol de integración (Twitch/YouTube/otro bot) → no se puede asignar a mano\n` +
          `• Me falta el permiso **Gestionar roles**`,
      });
    }

    const expiresAt = Date.now() + durationMs;
    rt.add({
      guildId: interaction.guild.id,
      userId: user.id,
      roleId: role.id,
      expiresAt,
      addedBy: interaction.user.id,
    });

    const embed = new EmbedBuilder()
      .setTitle('⏳ Rol temporal asignado')
      .setColor(0x57F287)
      .addFields(
        { name: 'Usuario', value: `${user}`, inline: true },
        { name: 'Rol', value: `<@&${role.id}>`, inline: true },
        { name: 'Duración', value: rt.humanize(durationMs), inline: true },
        { name: 'Se retira', value: `${rt.fmtRelative(expiresAt)}\n${rt.fmtUnix(expiresAt)}` },
        { name: 'Dado por', value: `${interaction.user}` }
      )
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });

    await ctx.logBot(
      interaction.client,
      `Rol temporal: <@&${role.id}> a ${user.tag} (${user.id}) durante ${rt.humanize(durationMs)} por ${interaction.user.tag}`
    );

    // aviso por DM al usuario (si tiene DMs abiertos)
    await user
      .send(
        `⏳ Se te ha dado el rol **${role.name}** en este servidor.\n` +
          `Se retirará automáticamente ${rt.fmtRelative(expiresAt)} (${rt.fmtUnix(expiresAt)}).`
      )
      .catch(() => {});
  },
};
