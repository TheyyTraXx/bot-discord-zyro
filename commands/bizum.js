const { EmbedBuilder } = require('discord.js');

// unica cuenta de Bizum
const CONTACT = '641044642';
const HOLDER = 'Francisco';

// precio -> { es, en, plan }
const PRICES = {
  6: { es: 'Semanal', en: 'Weekly', emoji: '📅' },
  12: { es: 'Mensual', en: 'Monthly', emoji: '🗓️' },
  35: { es: 'Lifetime', en: 'Lifetime', emoji: '♾️' },
};

// referencia de planes para el mensaje de ayuda
const PLAN_LIST = [
  '6 € — Semanal / Weekly',
  '12 € — Mensual / Monthly',
  '35 € — Lifetime',
].join('\n');

function buildEmbeds(price) {
  const plan = PRICES[price];

  const es = [
    `**Método:** 📱 Bizum`,
    `**Contacto:** \`${CONTACT}\``,
    `**Nombre:** ${HOLDER}`,
    `**Cantidad:** ${price} €`,
    `**Plan:** ${plan.es}`,
    '',
    `Cuando lo envíes, **manda el comprobante aquí** y te damos la key.`,
    '',
    '> ⚠️ Envía el importe exacto. Si el importe no coincide, no se procesa.',
  ].join('\n');

  const en = [
    `**Method:** 📱 Bizum`,
    `**Contact:** \`${CONTACT}\``,
    `**Name:** ${HOLDER}`,
    `**Amount:** ${price} €`,
    `**Plan:** ${plan.en}`,
    '',
    `Once sent, **post the receipt here** and we will give you your key.`,
    '',
    '> ⚠️ Send the exact amount. Payments with a different amount are not processed.',
  ].join('\n');

  const embedEs = new EmbedBuilder()
    .setTitle(`🇪🇸 Pago con Bizum — ${price} €`)
    .setDescription(es)
    .setColor(0x57F287);

  const embedEn = new EmbedBuilder()
    .setTitle(`🇺🇸 Bizum payment — ${price} €`)
    .setDescription(en)
    .setColor(0x5865F2);

  return { embedEs, embedEn, plan };
}

module.exports = {
  name: 'bizum',
  aliases: ['bz'],
  type: 'prefix',
  description: 'send the Bizum payment details for a plan (6, 12 or 35)',
  async execute(msg, args, ctx) {
    if (!ctx.isAdmin(msg.member)) {
      try { await msg.delete(); } catch {}
      const m = await msg.channel.send('no permission.').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 4000);
      return;
    }

    // limpiar el "€" si lo escriben
    const raw = String(args[0] || '').replace(/[^\d]/g, '');
    const price = Number(raw);

    if (!raw || !PRICES[price]) {
      try { await msg.delete(); } catch {}
      const help = await msg.channel
        .send(
          `uso: \`!bizum <precio>\`\n\n**Precios válidos:**\n${PLAN_LIST}`
        )
        .catch(() => null);
      if (help) setTimeout(() => help.delete().catch(() => {}), 10000);
      return;
    }

    try { await msg.delete(); } catch {}

    const ownerId = (msg.channel.topic || '').match(/userId:(\d+)/)?.[1] || null;
    const { embedEs, embedEn, plan } = buildEmbeds(price);

    const content = ownerId
      ? `<@${ownerId}> aquí tienes los datos para pagar con Bizum 👇`
      : 'aquí tienes los datos para pagar con Bizum 👇';

    const sent = await msg.channel
      .send({
        content,
        embeds: [embedEs, embedEn],
        allowedMentions: { users: ownerId ? [ownerId] : [] },
      })
      .catch(() => null);

    if (!sent) {
      await ctx.logBot(msg.client, `!bizum falló al enviar en #${msg.channel.name}`);
      return;
    }

    await ctx.logBot(
      msg.client,
      `!bizum ${price}€ (${plan.es}) por ${msg.author.tag} (${msg.author.id}) en #${msg.channel.name}`
    );
  },
};
