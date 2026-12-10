const { EmbedBuilder } = require('discord.js');

const SUPPORT_CHANNEL_ID = '1447234427083161810';

const METHODS = [
  { emoji: '💳', name: 'PayPal' },
  { emoji: '🪙', name: 'Crypto' },
  { emoji: '🧾', name: 'Paysafecard' },
  { emoji: '📱', name: 'Bizum' },
];

// metodos pausados: se muestran tachados con el aviso y el simbolo de prohibido
const DISABLED = [];

function methodLines() {
  return METHODS.map((m) => `${m.emoji} **${m.name}**`).join('\n');
}

function disabledLinesEs() {
  return DISABLED.map((m) => `🚫 ${m.emoji} ~~**${m.name}**~~ — *NO disponible temporalmente*`).join('\n');
}

function disabledLinesEn() {
  return DISABLED.map((m) => `🚫 ${m.emoji} ~~**${m.name}**~~ — *NOT available temporarily*`).join('\n');
}

const ES = [
  '**Selecciona el método de pago que prefieras.**',
  '',
  methodLines(),
  '',
  disabledLinesEs(),
  '',
  'Escribe aquí el método y te pasamos los datos: `!paypal <6/15/35>`, `!crypto` o `!bizum <6/12/35>`.',
  '',
  '> ⚠️ Nunca compartas tu clave ni datos de tu cuenta. Solo pedimos el pago.',
  '> 🔒 El staff **nunca** te escribirá por privado para pedirte pago. Todo se gestiona en este ticket.',
].join('\n');

const EN = [
  '**Choose the payment method you prefer.**',
  '',
  methodLines(),
  '',
  disabledLinesEn(),
  '',
  'Tell us here which one you want and we will send you the details: `!paypal <6/15/35>`, `!crypto` or `!bizum <6/12/35>`.',
  '',
  '> ⚠️ Never share your key or account details. We only ask for the payment.',
  '> 🔒 Staff will **never** DM you asking for payment. Everything is handled in this ticket.',
].join('\n');

module.exports = {
  name: 'pago',
  aliases: ['pay', 'payment', 'pagos', 'payments'],
  type: 'prefix',
  description: 'show the available payment methods to the ticket owner',
  async execute(msg, args, ctx) {
    if (!ctx.isAdmin(msg.member)) {
      try { await msg.delete(); } catch {}
      const m = await msg.channel.send('no permission.').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 4000);
      return;
    }

    try { await msg.delete(); } catch {}

    // dueño del ticket desde el topic del canal (userId:123)
    const ownerId = (msg.channel.topic || '').match(/userId:(\d+)/)?.[1] || null;
    const mention = ownerId ? `<@${ownerId}>` : '';

    const embedEs = new EmbedBuilder()
      .setTitle('💳 Métodos de pago')
      .setDescription(ES)
      .setColor(0x57F287);

    const embedEn = new EmbedBuilder()
      .setTitle('💳 Payment methods')
      .setDescription(EN)
      .setColor(0x5865F2);

    const content = ownerId
      ? `${mention} aquí tienes los métodos de pago disponibles 👇`
      : 'aquí tienes los métodos de pago disponibles 👇';

    const sent = await msg.channel
      .send({ content, embeds: [embedEs, embedEn], allowedMentions: { users: ownerId ? [ownerId] : [] } })
      .catch(() => null);

    if (!sent) {
      await ctx.logBot(msg.client, `!pago failed to send in #${msg.channel.name}`);
      return;
    }

    await ctx.logBot(
      msg.client,
      `!pago sent by ${msg.author.tag} (${msg.author.id}) in #${msg.channel.name}${ownerId ? ` -> ping <@${ownerId}>` : ' (sin dueño en el topic)'}`
    );
  },
};