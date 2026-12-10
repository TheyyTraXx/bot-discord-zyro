const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');

module.exports = {
  name: 'addroleall',
  type: 'slash',
  data: {
    name: 'addroleall',
    description: 'add a role to every member of the server (skips those who already have it)',
    options: [
      { name: 'rol', description: 'role to apply to all members', type: 8, required: true },
    ],
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }
    const role = interaction.options.getRole('rol');
    if (!role) return interaction.reply({ content: 'role not found.', ephemeral: true });

    await interaction.deferReply({ ephemeral: true });
    const members = await interaction.guild.members.fetch();
    const total = members.size;
    let applied = 0, skipped = 0, failed = 0;

    for (const member of members.values()) {
      if (member.user.bot) { skipped++; continue; }
      if (member.roles.cache.has(role.id)) { skipped++; continue; }
      try { await member.roles.add(role, 'addroleall'); applied++; }
      catch (err) { failed++; console.error(`failed ${member.user.tag}:`, err.message); }
      await new Promise((r) => setTimeout(r, 250));
    }
    return interaction.editReply({ content: `roles applied: ${applied}/${total} (skipped: ${skipped}, failed: ${failed})` });
  },
};
