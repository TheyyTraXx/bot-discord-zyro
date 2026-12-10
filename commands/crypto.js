const { EmbedBuilder } = require('discord.js');

// unica wallet
const ADDRESS = 'Lg21bovdSBhxFUVykuckBZ8a9naSPM2F66';

// precio opcional -> { es, en }
const PRICES = {
  6: { es: 'Semanal', en: 'Weekly' },
  15: { es: 'Mensual', en: 'Monthly' },
  35: { es: 'Lifetime', en: 'Lifetime' },
};

const PLAN_LIST = [
  '6 € — Semanal / Weekly',
  '15 € — Mensual / Monthly',
  '35 € — Lifetime',
].join('\n');

function buildEmbeds(price) {
  const plan = price ? PRICES[price] : null;

  const es = [
    '**Método:** 🪙 Crypto',
    '**Wallet:**',
    `\`${ADDRESS}\``,
    ...(plan ? [`**Cantidad:** ${price} €`, `**Plan:** ${plan.es}`, ''] : ['']),
    'Cuando lo envíes, **manda el comprobante (hash) aquí** y te damos la key.',
    '',
    '> ⚠️ Usa la red correcta de esta wallet. Si envías por otra red, el pago se pierde.',
  ].join('\n');

  const en = [
    '**Method:** 🪙 Crypto',
    '**Wallet:**',
    `\`${ADDRESS}\``,
    ...(plan ? [`**Amount:** ${price} €`, `**Plan:** ${plan.en}`, ''] : ['']),
    'Once sent, **post the receipt (hash) here** and we will give you your key.',
    '',
    '> ⚠️ Use the correct network for this wallet. Sending on another network loses the payment.',
  ].join('\n');

  const embedEs = new EmbedBuilder()
    .setTitle(plan ? `🇪🇸 Pago con Crypto — ${price} €` : '🇪🇸 Pago con Crypto')
    .setDescription(es)
    .setColor(0x57F287);

  const embedEn = new EmbedBuilder()
    .setTitle(plan ? `🇺🇸 Crypto payment — ${price} €` : '🇺🇸 Crypto payment')
    .setDescription(en)
    .setColor(0xF7931A);

  return { embedEs, embedEn, plan };
}

module.exports = {
  name: 'crypto',
  aliases: ['cripto', 'ltc'],
  type: 'prefix',
  description: 'send the crypto wallet to pay (price optional)',
  async execute(msg, args, ctx) {
    if (!ctx.isAdmin(msg.member)) {
      try { await msg.delete(); } catch {}
      const m = await msg.channel.send('no permission.').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 4000);
      return;
    }

    // el precio es opcional: sin argumento manda solo la wallet
    const raw = String(args[0] || '').replace(/[^\d]/g, '');
    const price = Number(raw);

    if (raw && !PRICES[price]) {
      try { await msg.delete(); } catch {}
      const help = await msg.channel
        .send(`uso: \`!crypto\` (sin precio) o \`!crypto <precio>\`\n\n**Precios válidos:**\n${PLAN_LIST}`)
        .catch(() => null);
      if (help) setTimeout(() => help.delete().catch(() => {}), 10000);
      return;
    }

    try { await msg.delete(); } catch {}

    const ownerId = (msg.channel.topic || '').match(/userId:(\d+)/)?.[1] || null;
    const { embedEs, embedEn, plan } = buildEmbeds(price || null);

    const content = ownerId
      ? `<@${ownerId}> aquí tienes la wallet para pagar con crypto 👇`
      : 'aquí tienes la wallet para pagar con crypto 👇';

    const sent = await msg.channel
      .send({
        content,
        embeds: [embedEs, embedEn],
        allowedMentions: { users: ownerId ? [ownerId] : [] },
      })
      .catch(() => null);

    if (!sent) {
      await ctx.logBot(msg.client, `!crypto falló al enviar en #${msg.channel.name}`);
      return;
    }

    await ctx.logBot(
      msg.client,
      `!crypto${plan ? ` ${price}€ (${plan.es})` : ''} por ${msg.author.tag} (${msg.author.id}) en #${msg.channel.name}`
    );
  },
};