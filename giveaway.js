const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const fs = require('fs');
const path = require('path');

// Persistencia: los sorteos deben sobrevivir a los reinicios de Render.
// Se guarda en un JSON junto al proceso (disco efimero en Render free, pero
// suficiente: si se pierde, el bot avisa y el sorteo simplemente no continua).
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '.data');
const DATA_FILE = path.join(DATA_DIR, 'giveaways.json');

/** @type {Map<string, Giveaway>} */
const giveaways = new Map();
let saveTimer = null;

function ensureDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (err) {
    console.error('giveaway: no se pudo crear el directorio de datos:', err.message);
  }
}

function load() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    for (const g of raw) giveaways.set(g.messageId, g);
    console.log(`giveaway: cargados ${giveaways.size} sorteo(s)`);
  } catch (err) {
    console.error('giveaway: error al cargar:', err.message);
  }
}

function saveNow() {
  try {
    ensureDir();
    fs.writeFileSync(DATA_FILE, JSON.stringify([...giveaways.values()], null, 2));
  } catch (err) {
    console.error('giveaway: error al guardar:', err.message);
  }
}

function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, 500);
}

function fmtUnix(ms) {
  return `<t:${Math.floor(ms / 1000)}:F>`;
}

function fmtRelative(ms) {
  return `<t:${Math.floor(ms / 1000)}:R>`;
}

function parseDuration(input) {
  if (!input) return null;
  const s = String(input).trim().toLowerCase();
  // formatos: 10m, 2h, 1d, 1h30m, 90 (minutos por defecto)
  const re = /(\d+)\s*(d|h|m|s)/g;
  let total = 0;
  let matched = false;
  let m;
  while ((m = re.exec(s))) {
    matched = true;
    const n = Number(m[1]);
    const u = m[2];
    total += n * (u === 'd' ? 86400000 : u === 'h' ? 3600000 : u === 'm' ? 60000 : 1000);
  }
  if (!matched) {
    const n = Number(s);
    if (Number.isFinite(n) && n > 0) return n * 60000;
    return null;
  }
  return total > 0 ? total : null;
}

function buildEmbed(g) {
  const entries = g.entries.length;
  const lines = [
    g.message || '',
    '',
    `**Requisito:** ${g.requirement || 'ninguno'}`,
    `**Ganadores:** ${g.winners}`,
    `**Termina:** ${fmtRelative(g.endsAt)}`,
    '',
    `> Pulsa **Entrar** para participar. Vuelve a pulsar para salir.`,
  ];

  // Backup de participantes dentro del embed: si el bot se reinicia, el loop
  // de recuperacion puede reconstruir la lista de participantes desde aqui.
  // Se codifican en base36 para que quepan muchos mas IDs en 1024 chars
  // (55 IDs pasan de 1044 a ~880 caracteres).
  const encodeIds = (ids) => ids.map((id) => BigInt(id).toString(36)).join('.');
  const packed = g.entries.length ? encodeIds(g.entries) : '';
  const backup = packed
    ? [{ name: '\u200b', value: packed.length > 1024 ? packed.slice(0, 1024) : packed }]
    : [];

  const embed = new EmbedBuilder()
    .setTitle(g.ended ? '🎉 Sorteo finalizado' : '🎉 Sorteo')
    .setDescription(lines.join('\n'))
    .setColor(g.ended ? 0x95A5A6 : 0xF1C40F)
    .addFields({ name: 'Participantes', value: `${entries}`, inline: true }, ...backup)
    .setFooter({ text: `ID: ${g.messageId}` })
    .setTimestamp(new Date(g.endsAt));

  if (g.imageUrl) embed.setImage(g.imageUrl);
  return embed;
}

function buildRow(g, disabled = false) {
  const count = g.entries.length;
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('gw_join')
      .setLabel(disabled ? 'Sorteo cerrado' : `Entrar (${count})`)
      .setEmoji('🎁')
      .setStyle(ButtonStyle.Success)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId('gw_leave')
      .setLabel('Salir')
      .setEmoji('🚪')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId('gw_list')
      .setLabel('Ver participantes')
      .setEmoji('📋')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled && false)
  );
}

async function refreshMessage(client, g) {
  try {
    const channel = await client.channels.fetch(g.channelId).catch(() => null);
    if (!channel) return null;
    const msg = await channel.messages.fetch(g.messageId).catch(() => null);
    if (!msg) return null;
    await msg.edit({ embeds: [buildEmbed(g)], components: [buildRow(g, g.ended)] });
    return msg;
  } catch (err) {
    console.error('giveaway refresh fallo:', err.message);
    return null;
  }
}

function pickWinners(entries, winners) {
  const pool = [...entries];
  const picked = [];
  const n = Math.min(winners, pool.length);
  for (let i = 0; i < n; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

async function finishGiveaway(client, g, { reroll = false } = {}) {
  const channel = await client.channels.fetch(g.channelId).catch(() => null);
  if (!channel) {
    giveaways.delete(g.messageId);
    saveNow();
    return null;
  }

  // si el sorteo ya vencio y no esta en memoria (reinicio del bot), lo recuperamos
  if (typeof g.entries === 'undefined' || !Array.isArray(g.entries)) {
    g.entries = g.entries || [];
  }

  if (g.entries.length === 0) {
    g.ended = true;
    g.winnerIds = [];
    await refreshMessage(client, g);
    await channel
      .send({
        content: `😔 Nadie participó en el sorteo **${g.title || 'Sorteo'}**. No hay ganador.`,
      })
      .catch(() => {});
    giveaways.delete(g.messageId);
    saveNow();
    return [];
  }

  const winnersPicked = pickWinners(g.entries, g.winners);
  g.ended = true;
  g.winnerIds = winnersPicked;
  g.endedAt = Date.now();
  await refreshMessage(client, g);

  const mentions = winnersPicked.map((id) => `<@${id}>`).join(', ');
  const embed = new EmbedBuilder()
    .setTitle(reroll ? '🎲 Reroll' : '🎉 ¡Ganador(es)!')
    .setDescription(
      `Sorteo: **${g.title || 'Sorteo'}**\n\n` +
        `🏆 ${mentions}\n\n` +
        `_Participantes totales: ${g.entries.length}_`
    )
    .setColor(0x57F287)
    .setTimestamp();

  await channel
    .send({ content: mentions, embeds: [embed], allowedMentions: { users: winnersPicked } })
    .catch(() => {});

  giveaways.delete(g.messageId);
  saveNow();
  return winnersPicked;
}

// ---------- recuperacion tras reinicio ----------
// Un sorteo puede haberse perdido de memoria (deploy, crash, disco efimero).
// Revisamos los mensajes recientes de los canales de texto buscando embeds de
// sorteo que ya vencieron y los reactivamos o finalizamos.
async function recoverOrphanGiveaways(client) {
  let found = 0;
  for (const guild of client.guilds.cache.values()) {
    const channels = guild.channels.cache.filter(
      (c) => c.isTextBased?.() && c.type === 0
    );
    for (const channel of channels.values()) {
      if (!channel.permissionsFor(guild.members.me)?.has('ReadMessageHistory')) continue;
      let messages;
      try {
        messages = await channel.messages.fetch({ limit: 50 });
      } catch { continue; }

      for (const msg of messages.values()) {
        if (msg.author.id !== client.user.id) continue;
        const embed = msg.embeds?.[0];
        if (!embed || !embed.footer?.text) continue;
        const m = embed.footer.text.match(/^ID:\s*(\d+)$/);
        if (!m) continue;
        if (m[1] !== msg.id) continue;         // no es un sorteo
        if (giveaways.has(msg.id)) continue;   // ya lo tenemos controlado

        // reconstruir el sorteo a partir del embed
        const field = (name) => embed.fields?.find((f) => f.name === name)?.value || '';
        const entriesTxt = field('Participantes');
        const winnersTxt = field('Ganadores');
        const endsTs = embed.timestamp ? new Date(embed.timestamp).getTime() : 0;
        const alreadyEnded = (embed.title || '').includes('finalizado');

        // recuperar participantes del campo de respaldo (base36 separado por punto)
        const backupRaw = embed.fields?.find((f) => f.name === '\u200b')?.value || '';
        // decodificacion BigInt pura: parseInt pierde precision con IDs de 18 digitos
        const fromBase36 = (str) => {
          let n = 0n;
          for (const ch of str) {
            const d = parseInt(ch, 36);
            if (Number.isNaN(d)) return null;
            n = n * 36n + BigInt(d);
          }
          return n.toString();
        };
        const recoveredEntries = backupRaw
          .split('.')
          .map((x) => fromBase36(x.trim()))
          .filter((x) => x && /^\d{17,20}$/.test(x));

        const g = {
          messageId: msg.id,
          channelId: channel.id,
          guildId: guild.id,
          hostId: '0',
          title: (embed.description || 'Sorteo').split(String.fromCharCode(10))[0],
          message: embed.description || '',
          requirement: field('Requisito') || 'ninguno',
          roleId: null,
          winners: Number(winnersTxt) || 1,
          entries: recoveredEntries,
          endsAt: endsTs,
          createdAt: msg.createdTimestamp,
          ended: alreadyEnded,
          imageUrl: embed.image?.url || null,
          recovered: true,
        };
        giveaways.set(msg.id, g);
        found++;
      }
    }
  }
  if (found > 0) {
    console.log(`giveaway: recuperados ${found} sorteo(s) del canal`);
    saveNow();
  }
  return found;
}

// ---------- loop de finalizacion ----------
let loopStarted = false;
function startLoop(client) {
  if (loopStarted) return;
  loopStarted = true;
  load();

  // primera pasada de recuperacion tras un reinicio
  setTimeout(() => {
    recoverOrphanGiveaways(client).catch((err) =>
      console.error('giveaway recovery error:', err.message)
    );
  }, 8000);

  setInterval(async () => {
    const now = Date.now();
    for (const g of [...giveaways.values()]) {
      if (g.ended) continue;
      if (now >= g.endsAt) {
        await finishGiveaway(client, g).catch((err) =>
          console.error('giveaway finish error:', err.message)
        );
      }
    }
  }, 10000);

  console.log('giveaway system ready');
}

// ---------- botones ----------
function getGiveaway(interaction) {
  if (!interaction.isButton()) return null;
  return giveaways.get(interaction.message.id) || null;
}

async function handleButton(interaction) {
  const id = interaction.customId;
  if (!['gw_join', 'gw_leave', 'gw_list'].includes(id)) return false;

  const g = giveaways.get(interaction.message.id);
  if (!g) {
    await interaction.reply({ content: 'este sorteo ya no está activo.', ephemeral: true }).catch(() => {});
    return true;
  }

  if (g.ended) {
    await interaction.reply({ content: 'este sorteo ya ha terminado.', ephemeral: true }).catch(() => {});
    return true;
  }

  const uid = interaction.user.id;

  if (id === 'gw_join') {
    // requisito de producto: comprobacion opcional por rol
    if (g.roleId && !interaction.member.roles.cache.has(g.roleId)) {
      await interaction.reply({
        content: `para entrar necesitas el rol <@&${g.roleId}>.`,
        ephemeral: true,
      }).catch(() => {});
      return true;
    }
    if (g.entries.includes(uid)) {
      await interaction.reply({ content: 'ya estás dentro del sorteo ✔️', ephemeral: true }).catch(() => {});
      return true;
    }
    g.entries.push(uid);
    save();
    await refreshMessage(interaction.client, g);
    await interaction.reply({ content: '✅ ¡estás dentro! suerte.', ephemeral: true }).catch(() => {});
    return true;
  }

  if (id === 'gw_leave') {
    const i = g.entries.indexOf(uid);
    if (i === -1) {
      await interaction.reply({ content: 'no estabas participando.', ephemeral: true }).catch(() => {});
      return true;
    }
    g.entries.splice(i, 1);
    save();
    await refreshMessage(interaction.client, g);
    await interaction.reply({ content: '👋 has salido del sorteo.', ephemeral: true }).catch(() => {});
    return true;
  }

  if (id === 'gw_list') {
    if (g.entries.length === 0) {
      await interaction.reply({ content: 'todavía no hay participantes.', ephemeral: true }).catch(() => {});
      return true;
    }
    const shown = g.entries.slice(-30).map((x) => `<@${x}>`).join('\n');
    const extra = g.entries.length > 30 ? `\n_...y ${g.entries.length - 30} más_` : '';
    await interaction.reply({
      content: `**Participantes (${g.entries.length}):**\n${shown}${extra}`,
      ephemeral: true,
      allowedMentions: { users: [] },
    }).catch(() => {});
    return true;
  }

  return true;
}

// ---------- creacion desde /giveaway ----------
async function create(interaction, opts) {
  const { channel, durationMs, winners, message, requirement, roleId, imageUrl, title } = opts;

  const endsAt = Date.now() + durationMs;

  const sent = await channel.send({
    embeds: [
      buildEmbed({
        message,
        requirement,
        winners,
        endsAt,
        entries: [],
        ended: false,
        title,
        imageUrl,
      }),
    ],
    components: [buildRow({ entries: [], ended: false })],
  });

  const g = {
    messageId: sent.id,
    channelId: channel.id,
    guildId: channel.guild.id,
    hostId: interaction.user.id,
    title: title || 'Sorteo',
    message,
    requirement,
    roleId: roleId || null,
    winners,
    entries: [],
    endsAt,
    createdAt: Date.now(),
    ended: false,
    imageUrl: imageUrl || null,
  };

  giveaways.set(sent.id, g);
  saveNow();

  // ajustar el id en el embed (se muestra en el footer)
  await refreshMessage(interaction.client, g);
  return g;
}

module.exports = {
  startLoop,
  recoverOrphanGiveaways,
  handleButton,
  create,
  giveaways,
  parseDuration,
  fmtUnix,
  fmtRelative,
  buildEmbed,
  buildRow,
  refreshMessage,
  finishGiveaway,
  pickWinners,
};
