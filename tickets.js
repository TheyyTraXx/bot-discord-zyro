const { EmbedBuilder } = require('discord.js');

const TICKET_CATEGORY_ID = '1455370729020199033';
const LOG_CHANNEL_ID = '1517588518249955479';

// aviso cuando alguien no contesta en 6 h
const WARN_AFTER_MS = 6 * 60 * 60 * 1000;
// cierre automatico si el cliente lleva 24 h sin responder
const CLOSE_AFTER_MS = 24 * 60 * 60 * 1000;
// cada cuanto revisamos
const CHECK_INTERVAL_MS = 5 * 60 * 1000;

// channelId -> { lastStaff, lastUser, warnedFor }
const state = new Map();

function isStaff(member, whitelistRoleId) {
  if (!member) return false;
  if (member.permissions?.has('Administrator')) return true;
  return member.roles?.cache?.has(whitelistRoleId) ?? false;
}

// saca el userId del cliente desde el topic del canal (userId:123)
function ticketUserId(channel) {
  return String(channel.topic || '').match(/userId:(\d+)/)?.[1] || null;
}

/**
 * Registra actividad en un canal de ticket.
 * Llamar desde messageCreate para cada mensaje en la categoria.
 */
function trackMessage(channel, member, whitelistRoleId, channelUserId) {
  if (channel.parentId !== TICKET_CATEGORY_ID) return;

  const uid = ticketUserId(channel) || channelUserId || null;
  const entry = state.get(channel.id) || { lastStaff: 0, lastUser: 0, warnedFor: null };
  const now = Date.now();

  const fromStaff = isStaff(member, whitelistRoleId);
  const isOwner = uid && member && member.id === uid;

  if (fromStaff) {
    entry.lastStaff = now;
    entry.warnedFor = null; // el staff respondio, resetea aviso
  } else if (isOwner) {
    entry.lastUser = now;
    entry.warnedFor = null; // el cliente respondio, resetea aviso
  }

  state.set(channel.id, entry);
}

/**
 * Da de alta el ticket al abrirse (el canal recien creado cuenta como actividad).
 */
function registerTicket(channel, userId) {
  const now = Date.now();
  state.set(channel.id, { lastStaff: now, lastUser: now, warnedFor: null, userId });
}

async function closeTicketForTimeout(channel, reason, client, opts = {}) {
  const { dm = true } = opts;
  const uid = ticketUserId(channel) || state.get(channel.id)?.userId;
  const user = uid ? await client.users.fetch(uid).catch(() => null) : null;

  // transcript basico: ultimos mensajes antes de borrar
  let transcript = '';
  try {
    const msgs = await channel.messages.fetch({ limit: 50 });
    transcript = [...msgs.values()]
      .reverse()
      .map((m) => `[${new Date(m.createdTimestamp).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}] ${m.author.tag}: ${m.content || '(embed/archivo)'}`)
      .join('\n')
      .slice(0, 3500);
  } catch {}

  const logChannel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (logChannel) {
    const embed = new EmbedBuilder()
      .setTitle('Ticket Closed — Timeout')
      .addFields(
        { name: 'Ticket', value: channel.name, inline: true },
        { name: 'Opened by', value: user ? `${user.tag} (${user.id})` : (uid || 'unknown'), inline: true },
        { name: 'Closed by', value: 'automatic (no response)', inline: true },
        { name: 'Created', value: new Date(channel.createdAt).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'medium' }), inline: true },
        { name: 'Closed', value: new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'medium' }), inline: true },
        { name: 'Reason', value: reason, inline: true },
      )
      .setColor(0xED4245)
      .setTimestamp();

    if (transcript) {
      // Discord limita a 1024 por campo, mandamos el transcript como archivo
      embed.addFields({ name: 'Last messages', value: '```\n' + transcript.slice(0, 1000) + '\n```' });
    }
    await logChannel.send({ embeds: [embed] }).catch(() => {});
  }

  // avisar al cliente por DM antes de borrar
  if (user && dm) {
    await user
      .send(`Tu ticket **${channel.name}** ha sido cerrado automáticamente por inactividad (24 h sin respuesta). Si sigues necesitando ayuda, abre un ticket nuevo.`)
      .catch(() => {});
  }

  state.delete(channel.id);
  await channel.delete('ticket timeout - no user response 24h').catch(() => {});
}

async function checkTickets(client, whitelistRoleId) {
  const guild = client.guilds.cache.first();
  if (!guild) return;

  const channels = guild.channels.cache.filter(
    (c) => c.parentId === TICKET_CATEGORY_ID && c.isTextBased?.()
  );

  const now = Date.now();

  for (const channel of channels.values()) {
    if (!state.has(channel.id)) {
      // canal existente sin estado: lo inicializamos con su ultimo mensaje
      let last = channel.createdAt.getTime();
      try {
        const msgs = await channel.messages.fetch({ limit: 1 });
        const m = msgs.first();
        if (m) last = m.createdTimestamp;
      } catch {}
      state.set(channel.id, { lastStaff: last, lastUser: last, warnedFor: null });
    }

    const entry = state.get(channel.id);
    const uid = ticketUserId(channel) || entry.userId;
    // 0 = nunca ha hablado; usamos la creacion del canal como referencia
    const born = channel.createdAt.getTime();
    const lastStaff = entry.lastStaff || born;
    const lastUser = entry.lastUser || born;

    // 0) el cliente ya no esta en el servidor -> cierre inmediato
    if (uid) {
      const stillMember = await guild.members.fetch(uid).then(() => true).catch(() => false);
      if (!stillMember) {
        await closeTicketForTimeout(
          channel,
          'cliente salió del servidor',
          client,
          { dm: false }
        );
        continue;
      }
    }

    // quien hablo ultimo -> le toca responder al otro
    const waitingOnUser = lastStaff > lastUser;

    // 1) 24 h sin respuesta del cliente -> cierre automatico
    //    solo si el staff le pregunto algo y el cliente nunca respondio
    if (waitingOnUser && uid) {
      const userSilent = now - lastStaff;
      if (userSilent >= CLOSE_AFTER_MS) {
        await closeTicketForTimeout(
          channel,
          `timeout — cliente sin responder 24 h`,
          client
        );
        continue;
      }
    }

    // 2) 6 h sin respuesta -> ping al que le toca contestar
    if (now - (waitingOnUser ? lastStaff : lastUser) >= WARN_AFTER_MS) {
      const marker = waitingOnUser ? 'user' : 'staff';
      if (entry.warnedFor !== marker) {
        let content;
        if (waitingOnUser && uid) {
          content = `<@${uid}> Oye, seguimos esperando tu respuesta en este ticket. Si no contestas en 24 h, se cerrará automáticamente.`;
        } else if (waitingOnUser) {
          content = `Este ticket lleva 6 h sin respuesta.`;
        } else {
          content = `<@&${whitelistRoleId}> Este ticket lleva 6 h sin respuesta del staff. `;
        }
        try {
          await channel.send({ content });
          entry.warnedFor = marker;
        } catch (err) {
          console.error('ticket inactivity warn failed:', err.message);
        }
      }
    }
  }

  // limpia estado de canales borrados
  for (const id of state.keys()) {
    if (!guild.channels.cache.has(id)) state.delete(id);
  }
}

function startTicketInactivity(client, whitelistRoleId) {
  // pasada inicial a los 2 min de arrancar
  setTimeout(() => checkTickets(client, whitelistRoleId).catch(() => {}), 2 * 60 * 1000);
  setInterval(() => checkTickets(client, whitelistRoleId).catch(() => {}), CHECK_INTERVAL_MS);
  console.log('ticket inactivity monitor enabled (warn 6h, close 24h)');
}

/**
 * Cierra al instante los tickets de un usuario que acaba de salir del servidor.
 * Se llama desde el evento guildMemberRemove.
 */
async function closeTicketsOfLeaver(guild, userId, client) {
  const channels = guild.channels.cache.filter(
    (c) => c.parentId === TICKET_CATEGORY_ID && c.isTextBased?.()
  );
  const mine = channels.filter((c) => ticketUserId(c) === String(userId));
  for (const channel of mine.values()) {
    await closeTicketForTimeout(channel, 'cliente salió del servidor', client, { dm: false });
  }
  return mine.size;
}

module.exports = {
  startTicketInactivity,
  trackMessage,
  registerTicket,
  closeTicketsOfLeaver,
  TICKET_CATEGORY_ID,
  WARN_AFTER_MS,
  CLOSE_AFTER_MS,
};
