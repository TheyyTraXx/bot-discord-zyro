const { EmbedBuilder } = require('discord.js');

// unica cuenta de PayPal
const EMAIL = 'gilcastellanoalexia@gmail.com';

// precio -> { es, en, emoji }
const PRICES = {
  6: { es: 'Semanal', en: 'Weekly', emoji: '📅' },
  15: { es: 'Mensual', en: 'Monthly', emoji: '🗓️' },
  35: { es: 'Lifetime', en: 'Lifetime', emoji: '♾️' },
};

const PLAN_LIST = [
  '6 € — Semanal / Weekly',
  '15 € — Mensual / Monthly',
  '35 € — Lifetime',
].join('\n');

function buildEmbeds(price) {
  const plan = PRICES[price];

  const es = [
    '**Método:** 💳 PayPal',
    `**Cuenta:** \`${EMAIL}\``,
    `**Cantidad:** ${price} €`,
    `**Plan:** ${plan.es}`,
    '',
    'Cuando lo envíes, **manda el comprobante aquí** y te damos la key.',
    '',
    '> ⚠️ Envía el importe exacto. Si el importe no coincide, no se procesa.',
  ].join('\n');

  const en = [
    '**Method:** 💳 PayPal',
    `**Account:** \`${EMAIL}\``,
    `**Amount:** ${price} €`,
    `**Plan:** ${plan.en}`,
    '',
    'Once sent, **post the receipt here** and we will give you your key.',
    '',
    '> ⚠️ Send the exact amount. Payments with a different amount are not processed.',
  ].join('\n');

  const embedEs = new EmbedBuilder()
    .setTitle(`🇪🇸 Pago con PayPal — ${price} €`)
    .setDescription(es)
    .setColor(0x57F287);

  const embedEn = new EmbedBuilder()
    .setTitle(`🇺🇸 PayPal payment — ${price} €`)
    .setDescription(en)
    .setColor(0x0070BA);

  return { embedEs, embedEn, plan };
}

module.exports = {
  name: 'paypal',
  aliases: ['pp'],
  type: 'prefix',
  description: 'send the PayPal payment details for a plan (6, 15 or 35)',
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
        .send(`uso: \`!paypal <precio>\`\n\n**Precios válidos:**\n${PLAN_LIST}`)
        .catch(() => null);
      if (help) setTimeout(() => help.delete().catch(() => {}), 10000);
      return;
    }

    try { await msg.delete(); } catch {}

    const ownerId = (msg.channel.topic || '').match(/userId:(\d+)/)?.[1] || null;
    const { embedEs, embedEn, plan } = buildEmbeds(price);

    const content = ownerId
      ? `<@${ownerId}> aquí tienes los datos para pagar con PayPal 👇`
      : 'aquí tienes los datos para pagar con PayPal 👇';

    const sent = await msg.channel
      .send({
        content,
        embeds: [embedEs, embedEn],
        allowedMentions: { users: ownerId ? [ownerId] : [] },
      })
      .catch(() => null);

    if (!sent) {
      await ctx.logBot(msg.client, `!paypal falló al enviar en #${msg.channel.name}`);
      return;
    }

    await ctx.logBot(
      msg.client,
      `!paypal ${price}€ (${plan.es}) por ${msg.author.tag} (${msg.author.id}) en #${msg.channel.name}`
    );
  },
};