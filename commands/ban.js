const { EmbedBuilder } = require('discord.js');

const STAFF_ROLE_ID = '1447233219215753310';
const MIN_WORDS = 4;

function clean(raw) {
  return String(raw || '').replace(/\s+/g, ' ').trim();
}

module.exports = {
  name: 'ban',
  type: 'slash',
  data: {
    name: 'ban',
    description: 'banear a un usuario (solo staff)',
    options: [
      { type: 6, name: 'usuario', description: 'usuario a banear', required: true },
      { type: 3, name: 'motivo', description: 'motivo del ban (mínimo 4 palabras)', required: true, max_length: 500 },
    ],
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }
    if (!interaction.guild) {
      return interaction.reply({ content: 'esto solo funciona en el servidor.', ephemeral: true });
    }

    const user = interaction.options.getUser('usuario');
    const staffRoleId = ctx.staffRoleId || STAFF_ROLE_ID;
    const motivo = clean(interaction.options.getString('motivo'));
    const palabras = motivo ? motivo.split(' ').filter(Boolean).length : 0;

    if (palabras < MIN_WORDS) {
      return interaction.reply({
        content: `⚠️ el motivo tiene que tener al menos **${MIN_WORDS} palabras** (has puesto ${palabras}).\nEjemplo: \`/ban usuario:@tio motivo:raid en el servidor con multicuentas\``,
        ephemeral: true,
      });
    }

    if (user.id === interaction.user.id) {
      return interaction.reply({ content: 'no te puedes banear a ti mismo.', ephemeral: true });
    }
    if (user.id === interaction.client.user.id) {
      return interaction.reply({ content: 'no me voy a banear a mí mismo.', ephemeral: true });
    }
    if (user.id === interaction.guild.ownerId) {
      return interaction.reply({ content: 'no puedo banear al dueño del servidor.', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    const member = await guild.members.fetch(user.id).catch(() => null);
    if (member) {
      if (member.roles.cache.has(staffRoleId)) {
        return interaction.editReply({ content: 'ese usuario es staff, no lo voy a banear.' });
      }
      if (!member.bannable) {
        return interaction.editReply({ content: 'no puedo banearlo: tiene un rol igual o por encima del mío.' });
      }
    }

    // aviso por privado antes del ban (si tiene los DMs abiertos)
    let avisado = false;
    try {
      await user.send(`🔨 Has sido **baneado** de **${guild.name}**.\n\n**Motivo:** ${motivo}\n\nSi crees que es un error, abre un ticket en el servidor.`);
      avisado = true;
    } catch {}

    try {
      await guild.bans.create(user.id, { reason: `${motivo} (por ${interaction.user.tag})` });
    } catch (err) {
      return interaction.editReply({ content: `no pude banearlo: ${err.message}` });
    }

    const embed = new EmbedBuilder()
      .setTitle('🔨 Usuario baneado')
      .setColor(0xED4245)
      .addFields(
        { name: 'Usuario', value: `${user.tag} (${user.id})`, inline: true },
        { name: 'Staff', value: `${interaction.user.tag}`, inline: true },
        { name: 'Motivo', value: motivo },
      )
      .setFooter({ text: avisado ? 'aviso enviado por DM' : 'no se pudo avisar por DM' })
      .setTimestamp();

    await ctx.logBot(interaction.client, `🔨 /ban => ${user.tag} (${user.id}) por ${interaction.user.tag} (${interaction.user.id}) | motivo: ${motivo}`);

    return interaction.editReply({ embeds: [embed] });
  },
};