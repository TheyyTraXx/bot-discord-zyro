const { EmbedBuilder } = require('discord.js');

const ES = [
  '**TikTok / YT Channel Link**',
  '`—`',
  '',
  '**Seguidores / Suscriptores**',
  '`—`',
  '',
  '**Vídeo con más / menos visitas**',
  '`—`',
  '',
  '**Calidad de edición / (Inglés)**',
  '`—`',
].join('\n');

const EN = [
  '**TikTok / YT Channel Link**',
  '`—`',
  '',
  '**Followers / Subscribers**',
  '`—`',
  '',
  '**Video with most / least views**',
  '`—`',
  '',
  '**Editing quality / (English)**',
  '`—`',
].join('\n');

module.exports = {
  name: 'content',
  aliases: ['contenido', 'media'],
  type: 'prefix',
  description: 'post the content media form (ES/EN)',
  async execute(msg, args, ctx) {
    if (!ctx.isAdmin(msg.member)) {
      try { await msg.delete(); } catch {}
      const m = await msg.channel.send('no permission.').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 4000);
      return;
    }

    try { await msg.delete(); } catch {}

    const embedEs = new EmbedBuilder()
      .setTitle('🇪🇸 Contenido / Media')
      .setDescription(ES)
      .setColor(0x57F287);

    const embedEn = new EmbedBuilder()
      .setTitle('🇺🇸 Content / Media')
      .setDescription(EN)
      .setColor(0x5865F2);

    const sent = await msg.channel.send({ embeds: [embedEs, embedEn] }).catch(() => null);
    if (!sent) {
      await ctx.logBot(msg.client, `!content failed to send in #${msg.channel.name}`);
      return;
    }

    await ctx.logBot(msg.client, `!content posted by ${msg.author.tag} (${msg.author.id}) in #${msg.channel.name}`);
  },
};
