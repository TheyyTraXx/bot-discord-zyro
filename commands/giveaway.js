const gw = require('../giveaway');

module.exports = {
  name: 'giveaway',
  type: 'slash',
  data: {
    name: 'giveaway',
    description: 'crear un sorteo (solo staff)',
    options: [
      {
        name: 'duracion',
        description: 'cuánto dura el sorteo (ej: 10m, 2h, 1d, 1h30m)',
        type: 3,
        required: true,
      },
      {
        name: 'mensaje',
        description: 'texto del sorteo (qué se sortea, condiciones...)',
        type: 3,
        required: true,
      },
      {
        name: 'canal',
        description: 'canal donde se publica (por defecto el actual)',
        type: 7,
        required: false,
        channel_types: [0, 5],
      },
      {
        name: 'ganadores',
        description: 'número de ganadores (por defecto 1)',
        type: 4,
        required: false,
        min_value: 1,
        max_value: 20,
      },
      {
        name: 'requisito',
        description: 'texto del requisito que se muestra (ej: "tener key activa")',
        type: 3,
        required: false,
      },
      {
        name: 'rol_requerido',
        description: 'rol obligatorio para poder entrar (opcional)',
        type: 8,
        required: false,
      },
      {
        name: 'imagen',
        description: 'URL de imagen para el embed (opcional)',
        type: 3,
        required: false,
      },
    ],
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const durRaw = interaction.options.getString('duracion');
    const durationMs = gw.parseDuration(durRaw);
    if (!durationMs) {
      return interaction.reply({
        content: 'duración no válida. usa por ejemplo: `10m`, `2h`, `1d`, `1h30m`.',
        ephemeral: true,
      });
    }
    if (durationMs < 30000) {
      return interaction.reply({ content: 'la duración mínima es de 30 segundos.', ephemeral: true });
    }
    if (durationMs > 30 * 86400000) {
      return interaction.reply({ content: 'la duración máxima es de 30 días.', ephemeral: true });
    }

    const message = interaction.options.getString('mensaje');
    const channel = interaction.options.getChannel('canal') || interaction.channel;
    const winners = interaction.options.getInteger('ganadores') || 1;
    const requirement = (interaction.options.getString('requisito') || '').trim();
    const role = interaction.options.getRole('rol_requerido');
    const imageUrl = (interaction.options.getString('imagen') || '').trim();

    if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
      return interaction.reply({ content: 'la imagen debe ser una URL que empiece por http(s)://', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const g = await gw.create(interaction, {
        channel,
        durationMs,
        winners,
        message,
        requirement: requirement || (role ? `rol <@&${role.id}>` : 'ninguno'),
        roleId: role?.id || null,
        imageUrl: imageUrl || null,
        title: message.slice(0, 60),
      });

      const endsAt = g.endsAt;
      await interaction.editReply({
        content:
          `✅ Sorteo creado en <#${channel.id}>\n` +
          `**Termina:** ${gw.fmtRelative(endsAt)} (${gw.fmtUnix(endsAt)})\n` +
          `**Ganadores:** ${winners}` +
          (role ? `\n**Rol requerido:** <@&${role.id}>` : ''),
      });

      await ctx.logBot(
        interaction.client,
        `Sorteo creado por ${interaction.user.tag} (${interaction.user.id}) en #${channel.name} — ${winners} ganador(es), termina en ${durRaw}`
      );
    } catch (err) {
      console.error('giveaway create failed:', err.message);
      await interaction.editReply({ content: `error creando el sorteo: ${err.message}` });
    }
  },
};
