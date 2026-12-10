const BOOSTER_ROLE_ID = '1489377578732228730';

module.exports = {
  name: 'boost',
  aliases: ['booster'],
  type: 'prefix',
  description: 'dar o quitar el rol de Booster manualmente (solo staff)',
  async execute(msg, args, ctx) {
    if (!ctx.isAdmin(msg.member)) {
      try { await msg.delete(); } catch {}
      return;
    }

    const sub = (args[0] || '').toLowerCase();
    const rawId = (args[1] || '').replace(/[^\d]/g, '');
    try { await msg.delete(); } catch {}

    if (!['add', 'remove', 'del'].includes(sub) || !/^\d{17,20}$/.test(rawId)) {
      const m = await msg.channel
        .send('uso:\n`!boost add <id>` — dar el rol Booster\n`!boost remove <id>` — quitarlo')
        .catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 12000);
      return;
    }

    const member = await msg.guild.members.fetch(rawId).catch(() => null);
    if (!member) {
      const m = await msg.channel.send('ese usuario no está en el servidor.').catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 8000);
      return;
    }

    const adding = sub === 'add';
    try {
      if (adding) {
        if (member.roles.cache.has(BOOSTER_ROLE_ID)) {
          const m = await msg.channel.send(`${member} ya tiene el rol de Booster.`).catch(() => null);
          if (m) setTimeout(() => m.delete().catch(() => {}), 8000);
          return;
        }
        await member.roles.add(BOOSTER_ROLE_ID, `manual by ${msg.author.tag}`);
      } else {
        if (!member.roles.cache.has(BOOSTER_ROLE_ID)) {
          const m = await msg.channel.send(`${member} no tiene el rol de Booster.`).catch(() => null);
          if (m) setTimeout(() => m.delete().catch(() => {}), 8000);
          return;
        }
        await member.roles.remove(BOOSTER_ROLE_ID, `manual by ${msg.author.tag}`);
      }
    } catch (err) {
      const m = await msg.channel
        .send(`no pude ${adding ? 'dar' : 'quitar'} el rol: \`${err.message}\``)
        .catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 10000);
      return;
    }

    const m = await msg.channel
      .send(`${adding ? '✅ Rol Booster dado a' : '✅ Rol Booster quitado a'} ${member}.`)
      .catch(() => null);
    if (m) setTimeout(() => m.delete().catch(() => {}), 8000);

    await ctx.logBot(
      msg.client,
      `Rol Booster ${adding ? 'dado a' : 'quitado a'} ${member.user.tag} (${member.id}) por ${msg.author.tag} (manual)`
    );
  },
};
