const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const TICKET_CATEGORY_ID = '1455370729020199033';
const LOG_CHANNEL_ID = '1517588518249955479';

function fmtDate(d) {
  return new Date(d).toLocaleString('es-ES', {
    timeZone: 'Europe/Madrid',
    dateStyle: 'short',
    timeStyle: 'medium',
  });
}

async function doClose(client, channel, closer, ctx) {
  const userId = (channel.topic || '').match(/userId:(\d+)/)?.[1];
  const user = userId ? await client.users.fetch(userId).catch(() => null) : null;
  const closedAt = new Date();

  await channel.send({
    embeds: [
      new EmbedBuilder()
        .setTitle('🔒 Ticket cerrado')
        .setDescription(`Este ticket ha sido cerrado por ${closer}.\n\nSi necesitas ayuda de nuevo, abre un ticket nuevo.`)
        .setColor(0xED4245)
        .setTimestamp(closedAt),
    ],
  }).catch(() => {});

  const logChannel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (logChannel) {
    const logEmbed = new EmbedBuilder()
      .setTitle('Ticket Closed')
      .addFields(
        { name: 'Ticket', value: channel.name, inline: true },
        { name: 'Opened by', value: user ? `${user.tag} (${user.id})` : (userId || 'unknown'), inline: true },
        { name: 'Closed by', value: `${closer.tag} (${closer.id})`, inline: true },
        { name: 'Reason', value: 'cerrado con /close', inline: true },
        { name: 'Created', value: fmtDate(channel.createdAt), inline: true },
        { name: 'Closed', value: fmtDate(closedAt), inline: true },
      )
      .setColor(0xED4245)
      .setTimestamp(closedAt);
    await logChannel.send({ embeds: [logEmbed] }).catch(() => {});
  }

  if (ctx?.logBot) await ctx.logBot(client, `/close usado por ${closer.tag} (${closer.id}) en #${channel.name}`);

  await new Promise((r) => setTimeout(r, 3000));
  await channel.delete('ticket closed with /close').catch(() => {});
}

module.exports = {
  name: 'close',
  type: 'slash',
  data: {
    name: 'close',
    description: 'cerrar este ticket (con confirmación, solo la ve quien lo ejecuta)',
  },
  validate(interaction) {
    const channel = interaction.channel;
    if (channel.parentId !== TICKET_CATEGORY_ID) {
      return `este comando solo funciona en canales de la categoría de tickets (<#${TICKET_CATEGORY_ID}>).`;
    }
    const me = channel.guild.members.me;
    if (!channel.permissionsFor(me)?.has('ManageChannels')) {
      return 'necesito el permiso **Gestionar canales** para cerrar este ticket.';
    }
    return null;
  },

  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const err = this.validate(interaction);
    if (err) return interaction.reply({ content: err, ephemeral: true });

    const embed = new EmbedBuilder()
      .setTitle('¿Cerrar este ticket?')
      .setDescription('Pulsa **Confirmar** para cerrarlo. El canal se borrará en unos segundos.')
      .setColor(0xFEE75C);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('confirm_close').setLabel('Confirmar').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('cancel_close').setLabel('Cancelar').setStyle(ButtonStyle.Secondary),
    );
    await interaction.reply({ embeds: [embed], components: [row], ephemeral: true });

    const btn = await interaction.channel
      .awaitMessageComponent({ time: 60000, filter: (i) => i.user.id === interaction.user.id && i.message.interaction?.id === interaction.id })
      .catch(() => null);

    if (!btn) {
      await interaction.editReply({ embeds: [new EmbedBuilder().setColor(0x95A5A6).setDescription('cierre cancelado (sin respuesta).')], components: [] }).catch(() => {});
      return;
    }
    if (btn.customId === 'cancel_close') {
      await btn.update({ embeds: [new EmbedBuilder().setColor(0x95A5A6).setDescription('cancelado.')], components: [] }).catch(() => {});
      return;
    }

    await btn.update({ embeds: [new EmbedBuilder().setColor(0xED4245).setDescription('🔒 Cerrando ticket...')], components: [] }).catch(() => {});
    await doClose(interaction.client, interaction.channel, interaction.user, ctx);
  },
};
