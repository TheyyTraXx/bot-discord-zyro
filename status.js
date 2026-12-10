const { EmbedBuilder } = require('discord.js');

const STATUS_CHANNEL_ID = '1561159477087182989';
const UPDATE_INTERVAL = 5 * 60 * 1000; // 5 minutos

let statusMessageId = null;

function formatUptime(ms) {
  const s = Math.floor((ms || 0) / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  parts.push(`${h}h`, `${m}m`, `${sec}s`);
  return parts.join(' ');
}

function buildEmbed(client) {
  const now = new Date();
  const mem = process.memoryUsage();
  const ping = Math.max(0, Math.round(client.ws.ping));
  const guilds = client.guilds.cache.size;
  const members = client.guilds.cache.reduce((a, g) => a + (g.memberCount || 0), 0);
  const channels = client.channels.cache.size;
  const commands = require('fs').readdirSync(require('path').join(__dirname, 'commands')).filter((f) => f.endsWith('.js')).length;

  return new EmbedBuilder()
    .setTitle('Bot Status')
    .setColor(0x57F287)
    .addFields(
      { name: 'Status', value: '🟢 Online', inline: true },
      { name: 'Ping', value: `${ping} ms`, inline: true },
      { name: 'Uptime', value: formatUptime(client.uptime), inline: true },
      { name: 'Servers', value: `${guilds}`, inline: true },
      { name: 'Members', value: `${members}`, inline: true },
      { name: 'Channels', value: `${channels}`, inline: true },
      { name: 'Commands', value: `${commands}`, inline: true },
      { name: 'Memory', value: `${(mem.rss / 1024 / 1024).toFixed(1)} MB`, inline: true },
      { name: 'Node', value: process.version, inline: true },
    )
    .setFooter({ text: `Last updated: ${now.toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'medium' })}` })
    .setTimestamp(now);
}

async function findExistingStatusMessage(channel, client) {
  try {
    const messages = await channel.messages.fetch({ limit: 20 });
    for (const msg of messages.values()) {
      if (msg.author.id !== client.user.id) continue;
      if (msg.embeds.length && msg.embeds[0].title === 'Bot Status') return msg;
    }
  } catch {}
  return null;
}

async function updateStatus(client) {
  try {
    const channel = await client.channels.fetch(STATUS_CHANNEL_ID).catch(() => null);
    if (!channel) {
      console.error('status channel not found');
      return;
    }
    const embed = buildEmbed(client);
    if (!statusMessageId) {
      const existing = await findExistingStatusMessage(channel, client);
      if (existing) statusMessageId = existing.id;
    }
    if (statusMessageId) {
      try {
        const msg = await channel.messages.fetch(statusMessageId);
        await msg.edit({ embeds: [embed] });
        return;
      } catch {
        statusMessageId = null;
      }
    }
    const msg = await channel.send({ embeds: [embed] });
    statusMessageId = msg.id;
  } catch (err) {
    console.error('status update error:', err.message);
  }
}

function startStatusLoop(client) {
  setTimeout(() => updateStatus(client), 10000);
  setInterval(() => updateStatus(client), UPDATE_INTERVAL);
}

module.exports = { startStatusLoop, updateStatus };
