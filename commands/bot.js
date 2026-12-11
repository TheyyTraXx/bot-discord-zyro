const { EmbedBuilder } = require('discord.js');

function fmtUptime(s) {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return `${d ? d + 'd ' : ''}${h}h ${m}m ${sec}s`;
}

module.exports = {
  name: 'bot',
  type: 'slash',
  data: {
    name: 'bot',
    description: 'estado del bot',
    options: [
      {
        name: 'status',
        description: 'muestra el estado del bot en este canal',
        type: 1,
      },
    ],
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const client = ctx.client;
    const guild = interaction.guild;

    // latencia del websocket (del heartbeat) y del REST
    const wsPing = Math.max(0, Math.round(client.ws.ping));
    const t0 = Date.now();
    await guild.channels.fetch(interaction.channelId).catch(() => null);
    const restPing = Date.now() - t0;

    // uptime del proceso
    const uptime = fmtUptime(process.uptime());
    // desde cuando esta conectado el gateway
    const connectedSince = client.readyAt;
    const memMB = Math.round(process.memoryUsage().rss / 1024 / 1024);

    // canales de ticket abiertos
    const tickets = guild.channels.cache.filter((c) => c.type === 0 && c.name.startsWith('ticket-')).size;

    const embed = new EmbedBuilder()
      .setTitle('🤖 Estado del bot')
      .setThumbnail(client.user.displayAvatarURL({ size: 128 }))
      .setColor(0x57F287)
      .addFields(
        { name: '🟢 Conexión', value: `Conectado como **${client.user.tag}**\nDesde <t:${Math.floor(connectedSince.getTime() / 1000)}:R>`, inline: true },
        { name: '⏱️ Uptime', value: uptime, inline: true },
        { name: '📶 Latencia', value: `WebSocket: **${wsPing}ms**\nREST: **${restPing}ms**`, inline: true },
        { name: '🖥️ Servidores', value: `${client.guilds.cache.size}`, inline: true },
        { name: '🎫 Tickets abiertos', value: `${tickets} en <#1455370729020199033>`, inline: true },
        { name: '💾 Memoria', value: `${memMB} MB`, inline: true },
        { name: '⚙️ Sistema', value: `Node ${process.version}`, inline: true },
      )
      .setFooter({ text: `Bot status · solicitado por ${interaction.user.tag}` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  },
};
