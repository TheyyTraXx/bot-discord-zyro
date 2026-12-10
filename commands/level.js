const { EmbedBuilder } = require('discord.js');
const levels = require('../levels');

const PRODUCT_CHANNEL_ID = '1571415999163404298';

function buildLevelEmbed(target, user) {
  const p = levels.progress(user);
  const ready = p.current >= levels.REWARD_LEVEL;
  const claimed = user.rewardClaimed;

  const embed = new EmbedBuilder()
    .setAuthor({ name: target.username, iconURL: target.displayAvatarURL({ size: 128 }) })
    .setTitle(`🏅 Nivel ${p.current}`)
    .setColor(ready ? (claimed ? 0x95A5A6 : 0x57F287) : 0x5865F2)
    .addFields(
      { name: 'XP total', value: `${user.xp}`, inline: true },
      { name: 'Mensajes', value: `${user.messages}`, inline: true },
      { name: 'Nivel', value: `${p.current} / ${levels.MAX_LEVEL}`, inline: true }
    );

  if (!p.maxed) {
    embed.addFields({
      name: `Progreso al nivel ${p.next}`,
      value: `${levels.bar(p.percent)} **${p.percent}%**\n${p.into} / ${p.need} XP · faltan **${p.remaining}** mensajes`,
    });
  } else {
    embed.addFields({ name: 'Progreso', value: '🏆 Nivel máximo alcanzado' });
  }

  if (p.current >= levels.REWARD_LEVEL) {
    embed.addFields({
      name: '🎁 Recompensa nivel 10',
      value: claimed
        ? `_Ya reclamada${user.rewardedAt ? ` el <t:${Math.floor(user.rewardedAt / 1000)}:d>` : ''}._`
        : '✅ **¡Disponible!** Abre un ticket y reclama tus **2 semanas de key**.',
    });
  } else {
    embed.addFields({
      name: '🎁 Recompensa',
      value: `Al llegar al **nivel ${levels.REWARD_LEVEL}** (${levels.xpForLevel(levels.REWARD_LEVEL)} mensajes) ganas **2 semanas de key** del producto <#${PRODUCT_CHANNEL_ID}>.`,
    });
  }

  embed
    .addFields({
      name: '⏱️ Cómo se gana XP',
      value:
        `• **1 mensaje = 1 XP**\n` +
        `• Máximo **${levels.RATE_LIMIT} mensajes por minuto** (anti-spam)\n` +
        `• Mensajes de menos de ${levels.MIN_LENGTH} caracteres no cuentan`,
    })
    .setFooter({ text: 'Habla normal y sube solo. El spam no acelera nada.' })
    .setTimestamp();

  return embed;
}

module.exports = {
  name: 'level',
  type: 'slash',
  data: {
    name: 'level',
    description: 'ver tu nivel y progreso',
    options: [
      {
        name: 'usuario',
        description: 'usuario del que ver el nivel (por defecto tú)',
        type: 6,
        required: false,
      },
    ],
  },

  async execute(interaction, ctx) {
    const target = interaction.options.getUser('usuario') || interaction.user;
    const user = levels.getUser(target.id);
    const embed = buildLevelEmbed(target, user);
    return interaction.reply({ embeds: [embed] });
  },
};
