const gw = require('../giveaway');

module.exports = {
  name: 'gforce',
  aliases: ['sorteoahora'],
  type: 'prefix',
  description: 'forzar el cierre de un sorteo atascado por ID de mensaje (solo staff)',
  async execute(msg, args, ctx) {
    if (!ctx.isAdmin(msg.member)) {
      try { await msg.delete(); } catch {}
      return;
    }

    const id = (args[0] || '').replace(/[^\d]/g, '');
    try { await msg.delete(); } catch {}

    if (!/^\d{17,20}$/.test(id)) {
      const m = await msg.channel
        .send('uso: `!gforce <id_del_mensaje_del_sorteo>`')
        .catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 10000);
      return;
    }

    // 1) intentar desde memoria
    let g = gw.giveaways.get(id);

    // 2) si no está, recuperarlo del canal escaneando
    if (!g) {
      await gw.recoverOrphanGiveaways(msg.client).catch(() => {});
      g = gw.giveaways.get(id);
    }

    if (!g) {
      const m = await msg.channel
        .send(`no encuentro el sorteo \`${id}\`. Asegúrate de que el ID sea del mensaje del sorteo y de que esté en un canal visible para mí.`)
        .catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 12000);
      return;
    }

    // forzar vencimiento
    g.endsAt = Date.now() - 1000;

    const winners = await gw.finishGiveaway(msg.client, g).catch((err) => {
      console.error('gforce error:', err.message);
      return null;
    });

    if (winners === null) {
      const m = await msg.channel.send('no pude cerrar el sorteo (canal no encontrado).').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 8000);
      return;
    }

    if (winners.length === 0) {
      const m = await msg.channel
        .send('el sorteo se cerró, pero **no tenía participantes registrados** (probablemente el bot se reinició y se perdió la lista). Crea un sorteo nuevo.')
        .catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 15000);
      return;
    }

    await ctx.logBot(
      msg.client,
      `Sorteo forzado con !gforce por ${msg.author.tag} (${msg.author.id}) — ID ${id}`
    );
  },
};
