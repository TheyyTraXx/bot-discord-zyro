const { EmbedBuilder } = require('discord.js');

const BUYER_ROLE_ID = '1554506691486294109';
const PRODUCT_CHANNEL_ID = '1571415999163404298';
const LOADER_CHANNEL_ID = '1571760497718722630';
const TUTORIAL_CHANNEL_ID = '1574177906421276914';
const SUPPORT_CHANNEL_ID = '1447234427083161810';

const DM_ES = [
  `**Buenas** 👋`,
  ``,
  `Tienes acceso a nuestro producto <#${PRODUCT_CHANNEL_ID}>.`,
  ``,
  `Para conseguir el **loader** debes ir al canal <#${LOADER_CHANNEL_ID}> y descargarlo.`,
  ``,
  `Tienes el **tutorial paso a paso** en <#${TUTORIAL_CHANNEL_ID}>.`,
  ``,
  `Sigue bien las instrucciones para evitar **baneos futuros**.`,
  ``,
  `Cualquier duda, problema o sugerencia abre <#${SUPPORT_CHANNEL_ID}> para ayudarte.`,
  ``,
  `¡Gracias!`,
].join('\n');

const DM_EN = [
  `**Hello** 👋`,
  ``,
  `You now have access to our product <#${PRODUCT_CHANNEL_ID}>.`,
  ``,
  `To get the **loader** you must go to the <#${LOADER_CHANNEL_ID}> channel and download it.`,
  ``,
  `You have the **step-by-step tutorial** in <#${TUTORIAL_CHANNEL_ID}>.`,
  ``,
  `Follow the instructions carefully to avoid **future bans**.`,
  ``,
  `If you have any doubts, problems or suggestions, open <#${SUPPORT_CHANNEL_ID}> and we'll help you.`,
  ``,
  `Thanks!`,
].join('\n');

module.exports = {
  name: 'buyer',
  aliases: ['comprador'],
  type: 'prefix',
  description: 'give the buyer role to a user and DM them the product access info',
  async execute(msg, args, ctx) {
    if (!ctx.isAdmin(msg.member)) {
      try { await msg.delete(); } catch {}
      const m = await msg.channel.send('no permission.').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 4000);
      return;
    }

    const raw = (args[0] || '').replace(/[<@!>]/g, '');
    if (!/^\d{17,20}$/.test(raw)) {
      const m = await msg.channel.send('usage: `!buyer <user id>`').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 6000);
      try { await msg.delete(); } catch {}
      return;
    }

    const member = await msg.guild.members.fetch(raw).catch(() => null);
    if (!member) {
      const m = await msg.channel.send(`user \`${raw}\` is not in this server.`).catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 6000);
      try { await msg.delete(); } catch {}
      return;
    }

    // give the role
    try {
      if (!member.roles.cache.has(BUYER_ROLE_ID)) {
        await member.roles.add(BUYER_ROLE_ID, `buyer command by ${msg.author.tag}`);
      }
    } catch (err) {
      console.error('buyer role add failed:', err.message);
      const m = await msg.channel.send(`failed to add role: \`${err.message}\``).catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 8000);
      try { await msg.delete(); } catch {}
      return;
    }

    // DM the user (Spanish + English)
    let dmOk = true;
    try {
      const embedEs = new EmbedBuilder()
        .setTitle('🇪🇸 Acceso al producto')
        .setDescription(DM_ES)
        .setColor(0x57F287);
      const embedEn = new EmbedBuilder()
        .setTitle('🇺🇸 Product access')
        .setDescription(DM_EN)
        .setColor(0x5865F2);
      await member.send({ embeds: [embedEs, embedEn] });
    } catch (err) {
      dmOk = false;
      console.error('buyer dm failed:', err.message);
    }

    try { await msg.delete(); } catch {}
    const confirm = await msg.channel
      .send(
        dmOk
          ? `✅ role <@&${BUYER_ROLE_ID}> given to ${member} and DM sent.`
          : `⚠️ role <@&${BUYER_ROLE_ID}> given to ${member}, but the DM could not be sent (DMs closed).`
      )
      .catch(() => null);
    if (confirm) setTimeout(() => confirm.delete().catch(() => {}), 10000);

    await ctx.logBot(msg.client, `Buyer command by ${msg.author.tag} (${msg.author.id}) -> ${member.user.tag} (${member.id}) | DM ${dmOk ? 'sent' : 'failed'}`);
  },
};
