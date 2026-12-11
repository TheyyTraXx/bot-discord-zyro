const { EmbedBuilder } = require('discord.js');

const TICKET_CATEGORY_ID = '1455370729020199033';
const LOG_CHANNEL_ID = '1517588518249955479';

// metodos de pago disponibles en /pago (la tercera es placeholder: se cambia cuando toque)
const METODOS = [
  { name: 'PayPal', emoji: '💳' },
  { name: 'Crypto USDT', emoji: '🪙' },
  { name: 'Otro', emoji: '❓' },
];

module.exports = {
  name: 'pago',
  type: 'slash',
  data: {
    name: 'pago',
    description: 'declara un pago en este ticket (método + cantidad)',
    options: [
      {
        name: 'metodo',
        description: 'método con el que pagaste',
        type: 3, // string
        required: true,
        choices: METODOS.map((m) => ({ name: `${m.emoji} ${m.name}`, value: m.name })),
      },
      {
        name: 'cantidad',
        description: 'cantidad pagada (ej. 15€, 35 EUR, 20 USDT...)',
        type: 3, // string
        required: true,
        maxLength: 50,
      },
    ],
  },
  async execute(interaction, ctx) {
    const channel = interaction.channel;
    if (!channel || channel.parentId !== TICKET_CATEGORY_ID) {
      return interaction.reply({
        content: '⚠️ este comando solo funciona dentro de un ticket (categoría <#' + TICKET_CATEGORY_ID + '>).',
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });

    const metodo = interaction.options.getString('metodo');
    const cantidad = interaction.options.getString('cantidad').trim();
    const owner = (channel.topic || '').match(/userId:(\d+)/)?.[1];

    const emoji = (METODOS.find((m) => m.name === metodo) || {}).emoji || '💰';
    const embed = new EmbedBuilder()
      .setTitle(`${emoji} Pago declarado — ${metodo}`)
      .setDescription(
        `**English:** ${interaction.user} declared a payment of **${cantidad}** via **${metodo}**. Staff, please verify it.\n\n` +
          `**Español:** ${interaction.user} ha declarado un pago de **${cantidad}** por **${metodo}**. Staff, verificarlo, por favor.`
      )
      .addFields(
        { name: 'Método', value: `${emoji} ${metodo}`, inline: true },
        { name: 'Cantidad', value: `**${cantidad}**`, inline: true },
        { name: 'Pagado por', value: `${interaction.user}`, inline: true },
      )
      .setColor(0x57F287)
      .setTimestamp();

    // se etiqueta a quien abrio el ticket (dueño del canal)
    const content = owner
      ? `<@${owner}> 💰 pago declarado por ${interaction.user}: **${cantidad}** vía **${metodo}**`
      : `💰 pago declarado por ${interaction.user}: **${cantidad}** vía **${metodo}**`;

    const sent = await channel
      .send({
        content,
        embeds: [embed],
        allowedMentions: { users: owner ? [owner] : [] },
      })
      .catch((err) => null);

    if (!sent) {
      return interaction.editReply({ content: `⚠️ no pude publicar el pago en el ticket (código ${err?.code ?? '?'}).` });
    }

    await interaction.editReply({ content: '✅ pago publicado en el ticket.' });

    const logChannel = await interaction.client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
    if (logChannel) {
      await logChannel
        .send({
          content: `💰 /pago — ${interaction.user.tag} (${interaction.user.id}) declaró **${cantidad}** por **${metodo}** en #${channel.name}${owner ? ` (ticket de <@${owner}>)` : ''}`,
          allowedMentions: { users: owner ? [owner] : [] },
        })
        .catch(() => {});
    }
  },
};
