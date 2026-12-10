const { EmbedBuilder } = require('discord.js');
const { askAI } = require('../ai');

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED = ['png', 'jpg', 'jpeg', 'webp', 'gif'];

// limite por usuario: 5 preguntas cada 10 minutos
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const usage = new Map(); // userId -> [timestamps]

function checkRate(userId) {
  const now = Date.now();
  const arr = (usage.get(userId) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (arr.length >= RATE_LIMIT) return false;
  arr.push(now);
  usage.set(userId, arr);
  return true;
}

module.exports = {
  name: 'ask',
  type: 'slash',
  data: {
    name: 'ask',
    description: 'ask the Rob Run Slotted support assistant (support team only)',
    options: [
      {
        name: 'pregunta',
        description: 'what you want to ask about the product',
        type: 3,
        required: false,
      },
      {
        name: 'imagen',
        description: 'optional screenshot to analyze (error, menu, ticket...)',
        type: 11, // ATTACHMENT
        required: false,
      },
    ],
  },
  async execute(interaction, ctx) {
    // abierto a todos los clientes
    const question = (interaction.options.getString('pregunta') || '').trim();
    const attachment = interaction.options.getAttachment('imagen');

    if (!checkRate(interaction.user.id)) {
      return interaction.reply({
        content: 'has hecho muchas preguntas seguidas. espera unos minutos y vuelve a intentarlo.',
        ephemeral: true,
      });
    }

    if (!question && !attachment) {
      return interaction.reply({
        content: 'escribe una pregunta o adjunta una imagen.',
        ephemeral: true,
      });
    }

    // validar imagen
    let imageData = null; // { mime, data }
    if (attachment) {
      const ext = (attachment.name || '').split('.').pop().toLowerCase();
      if (!ALLOWED.includes(ext)) {
        return interaction.reply({
          content: `formato no soportado. usa: ${ALLOWED.join(', ')}`,
          ephemeral: true,
        });
      }
      if (attachment.size > MAX_IMAGE_BYTES) {
        return interaction.reply({
          content: 'la imagen es demasiado grande (máximo 8 MB).',
          ephemeral: true,
        });
      }
      try {
        const res = await fetch(attachment.url);
        if (!res.ok) throw new Error('download failed');
        const buf = Buffer.from(await res.arrayBuffer());
        const mime = attachment.contentType || `image/${ext === 'jpg' ? 'jpeg' : ext}`;
        imageData = { mime, data: buf.toString('base64') };
      } catch (err) {
        console.error('ask image download failed:', err.message);
        return interaction.reply({ content: 'no pude descargar la imagen.', ephemeral: true });
      }
    }

    await interaction.deferReply({ ephemeral: true });

    const result = await askAI(interaction.user.id, question || '¿Qué se ve en esta imagen?', imageData);

    if (!result.ok) {
      return interaction.editReply({ content: `⚠️ ${result.error}` });
    }

    // Discord limita a 4096 por descripción
    const chunks = [];
    let rest = result.answer;
    while (rest.length > 3900) {
      chunks.push(rest.slice(0, 3900));
      rest = rest.slice(3900);
    }
    if (rest) chunks.push(rest);

    const embed = new EmbedBuilder()
      .setTitle('🤖 Rob Run Slotted — Assistant')
      .setColor(0x5865F2)
      .setFooter({
        text: `${question ? question.slice(0, 80) : 'análisis de imagen'}${imageData ? ' · con imagen' : ''}`,
      })
      .setTimestamp();

    embed.setDescription(chunks[0]);
    if (imageData) embed.setThumbnail(attachment.url);

    await interaction.editReply({ embeds: [embed] });

    for (let i = 1; i < chunks.length; i++) {
      await interaction.followUp({
        embeds: [new EmbedBuilder().setColor(0x5865F2).setDescription(chunks[i])],
        ephemeral: true,
      });
    }

    await ctx.logBot(
      interaction.client,
      `AI ask by ${interaction.user.tag} (${interaction.user.id})${imageData ? ' [imagen]' : ''}: ${question.slice(0, 200)}`
    );
  },
};
