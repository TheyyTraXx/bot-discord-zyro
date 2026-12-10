const { EmbedBuilder } = require('discord.js');

const PREFIX = '!';

function buildPrefixLines(ctx) {
  const seen = new Set();
  const lines = [];
  for (const cmd of ctx.prefixCommands?.values() ?? []) {
    if (seen.has(cmd.name)) continue;
    seen.add(cmd.name);
    const aliases = cmd.aliases?.length
      ? ` (${cmd.aliases.map((a) => PREFIX + a).join(', ')})`
      : '';
    const lock = cmd.adminOnly ? ' 🔒' : '';
    lines.push(`**${PREFIX}${cmd.name}**${aliases}${lock} — ${cmd.description || 'no description'}`);
  }
  return lines.sort();
}

function buildSlashLines(ctx) {
  return (ctx.slashCommands ?? [])
    .slice()
    .sort((a, b) => a.data.name.localeCompare(b.data.name))
    .map((cmd) => `**/${cmd.data.name}** — ${cmd.data.description || 'no description'}`);
}

module.exports = {
  name: 'help',
  aliases: ['ayuda', 'comandos', 'commands'],
  type: 'prefix',
  description: 'sends you this command list via DM',
  async execute(msg, args, ctx) {
    const embed = new EmbedBuilder()
      .setTitle('Command list')
      .setDescription(`Prefix: \`${PREFIX}\` · 🔒 = admin only`)
      .setColor(0x5865F2)
      .addFields(
        { name: 'Prefix commands', value: buildPrefixLines(ctx).join('\n') || 'none' },
        { name: 'Slash commands', value: buildSlashLines(ctx).join('\n') || 'none' },
      )
      .setFooter({ text: 'Only you can see this message.' });

    try {
      await msg.author.send({ embeds: [embed] });
    } catch {
      const fallback = await msg.channel
        .send({
          content: `${msg.author} I couldn't DM you the command list, so here it is (deleted in 15s).`,
          embeds: [embed],
        })
        .catch(() => null);
      if (fallback) setTimeout(() => fallback.delete().catch(() => {}), 15000);
    }

    try { await msg.delete(); } catch {}
  },
};
