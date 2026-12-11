require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  ChannelType,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ApplicationCommandPermissionType,
} = require('discord.js');
const express = require('express');
const { startStatusLoop } = require('./status');
const { startTicketInactivity, trackMessage, registerTicket, closeTicketsOfLeaver } = require('./tickets');
const giveaway = require('./giveaway');
const antiraid = require('./antiraid');
const levels = require('./levels');
const roletemp = require('./roletemp');
const keyroles = require('./keyroles');
const pwf = require('./pwf');
const keylog = require('./keylog');

// ---------- resiliencia del proceso ----------
// En Render, si Node muere el bot queda offline hasta el siguiente arranque.
// Cualquier promesa sin catch tumbaba el proceso: se registra y se continua.
process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection]', (err && (err.stack || err.message)) || err);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', (err && (err.stack || err.message)) || err);
});

const VERIFIED_ROLE_ID = '1447233268050165912';
const VERIFIED_BACKFILL_WINDOW_MS = 24 * 60 * 60 * 1000;
const WHITELIST_ROLE_ID = '1447233219215753310';
const TICKET_CATEGORY_ID = '1455370729020199033';
const LOG_CHANNEL_ID = '1517588518249955479';
const ANTI_BOT_CHANNEL_ID = '1561728141808893962';
async function logBot(client, text) {
  try {
    const ch = await client.channels.fetch(LOG_CHANNEL_ID).catch((e) => {
      console.error('logBot fetch failed:', e.message);
      return null;
    });
    if (!ch) {
      console.error('logBot: channel not found', LOG_CHANNEL_ID);
      return;
    }
    await ch.send({ content: text }).catch((e) => {
      console.error('logBot send failed:', e.message, 'perms?', ch.permissionsFor?.(client.user)?.has?.('SendMessages'));
    });
  } catch (e) {
    console.error('logBot error:', e.message);
  }
}
const PREFIX = '!';

// Buffer circular de consola: los ultimos mensajes se sirven en /health para
// poder diagnosticar sin acceso a los logs del panel de Render.
const logBuffer = [];
for (const nivel of ['log', 'warn', 'error']) {
  const original = console[nivel].bind(console);
  console[nivel] = (...args) => {
    try {
      logBuffer.push(`${new Date().toISOString().slice(11, 19)} ${nivel} ${args.map(String).join(' ')}`.slice(0, 300));
      if (logBuffer.length > 40) logBuffer.shift();
    } catch {}
    original(...args);
  };
}

// En algunos despliegues (Render incluido) la salida a los WebSocket de Discord
// tiene que ir por el proxy corporativo. DISCORD_PROXY admite `http://ip:puerto`
// o el formato de Render `http://usuario:clave@host:puerto`.
const restOptions = {};
if (process.env.DISCORD_PROXY) {
  try {
    const { HttpsProxyAgent } = require('https-proxy-agent');
    restOptions.agent = new HttpsProxyAgent(process.env.DISCORD_PROXY);
    console.log('[proxy] usando DISCORD_PROXY para el gateway');
  } catch (err) {
    console.error('[proxy] no pude cargar https-proxy-agent:', err.message);
  }
}

const client = new Client({
  rest: restOptions,
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  // Sin esto el bot puede aparecer desconectado en Discord aunque el gateway
  // este arriba: la presencia solo se envia si se declara.
  presence: { status: 'online', activities: [{ name: '!help', type: 0 }] },
});

// ---------- diagnostico del gateway ----------
// Se guarda el ultimo fallo en memoria para poder verlo desde /health sin
// depender de los logs del panel.
const gwDiag = { error: null, close: null, reconnect: 0, loginError: null, intentos: 0 };
client.on('error', (err) => {
  gwDiag.error = err.message;
  console.error('[gateway] error:', err.message);
});
client.on('shardDisconnect', (event, id) => {
  gwDiag.close = event && event.code ? `${event.code} ${event.reason || ''}`.trim() : 'sin code';
  console.warn(`[gateway] shard ${id} desconectado (code ${event && event.code}); discord.js reintentara`);
});
client.on('debug', (m) => console.log('[dbg]', String(m).split('\n')[0].slice(0, 160)));
client.on('shardReconnecting', (id) => {
  gwDiag.reconnect += 1;
  console.log(`[gateway] shard ${id} reconectando`);
});
client.on('shardResume', (id) => console.log(`[gateway] shard ${id} sesion reanudada`));

// ---------- shared state ----------
const warnings = new Map();
const claimedBy = new Map();
const afkState = new Map(); // userId -> { mentioners: Set, originalNick: string|null }
const afkDmMessages = new Map(); // userId -> dm message id
const afkGuilds = new Map(); // userId -> guildId
const boostCounter = new Map(); // userId -> cuantos boosts ha puesto (estimado)
const BOOSTER_ROLE_ID = '1489377578732228730';
const boostRoleGiven = new Set(); // userIds a los que el bot dio el rol

// Comandos de administracion: SOLO el rol de soporte. Ni Administrador ni
// otros roles con ese permiso; si no tienes el rol, los comandos no corren.
function isAdmin(member) {
  if (!member) return false;
  return !!(member.roles?.cache?.has(WHITELIST_ROLE_ID));
}

// Permiso Administrador de verdad: se usa SOLO para los filtros de moderacion
// (enlaces, AFK, comandos de otros bots), nunca para autorizar comandos.
function hasAdminPerm(member) {
  if (!member) return false;
  if (member.permissions?.has(PermissionFlagsBits.Administrator)) return true;
  return member.roles?.cache?.some((r) => r.permissions.has(PermissionFlagsBits.Administrator)) ?? false;
}

function containsLink(text) {
  const t = String(text || '').toLowerCase();
  const norm = t.replace(/\s+/g, '');
  const patterns = [
    /https?:\/\//, /www\./, /discord\s*\.?\s*gg/i, /discordapp\.com\/invite/,
    /discord\.com\/invite/, /dsc\.gg/, /bit\.ly/, /tinyurl\.com/, /t\.co\//,
    /goo\.gl/, /ow\.ly/, /is\.gd/, /cutt\.ly/, /rb\.gy/, /shorturl\.at/,
    /linktr\.ee/, /telegram\.me/, /t\.me\//,
  ];
  for (const p of patterns) if (p.test(t) || p.test(norm)) return true;
  const domainRegex = /\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.[a-z]{2,6}(?:\/\S*)?/i;
  if (domainRegex.test(t) || domainRegex.test(norm)) return true;
  return false;
}

function fmtDate(d) {
  return d.toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short' });
}

const ctx = { isAdmin, hasAdminPerm, staffRoleId: WHITELIST_ROLE_ID, containsLink, warnings, claimedBy, afkState, afkDmMessages, afkGuilds, fmtDate, client, logBot };

async function assignVerifiedRole(member, reason = 'auto verified role on join', notify = true) {
  const guild = member.guild;
  try {
    if (member.roles.cache.has(VERIFIED_ROLE_ID)) return true;

    const role = await guild.roles.fetch(VERIFIED_ROLE_ID).catch(() => null);
    if (!role) {
      console.error(`[verified-role] ${guild.name}: role ${VERIFIED_ROLE_ID} not found`);
      return false;
    }

    const me = guild.members.me;
    if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      console.error(`[verified-role] ${guild.name}: missing Manage Roles`);
      if (notify) await logBot(guild.client, `⚠️ Can't assign <@&${VERIFIED_ROLE_ID}>: I'm missing **Manage Roles**.`);
      return false;
    }
    if (role.managed) {
      console.error(`[verified-role] ${guild.name}: "${role.name}" is an integration role`);
      return false;
    }
    if (role.position >= me.roles.highest.position) {
      console.error(`[verified-role] ${guild.name}: "${role.name}" (pos ${role.position}) is above my top role "${me.roles.highest.name}" (pos ${me.roles.highest.position})`);
      if (notify) await logBot(guild.client, `⚠️ Can't assign <@&${VERIFIED_ROLE_ID}>: it's above my highest role ("${me.roles.highest.name}").`);
      return false;
    }

    await member.roles.add(role, reason);
    console.log(`[verified-role] ${member.user.tag} (${member.id}) -> ${role.name} [${reason}]`);
    return true;
  } catch (err) {
    console.error(`[verified-role] failed for ${member.user.tag} (${member.id}), pending=${member.pending}: ${err.code || err.name} ${err.message}`);
    if (notify) await logBot(guild.client, `⚠️ Failed assigning <@&${VERIFIED_ROLE_ID}> to ${member.user.tag} (${member.id}): \`${err.code || err.name}: ${err.message}\``);
    return false;
  }
}

async function verifyRoleSetup(client) {
  for (const guild of client.guilds.cache.values()) {
    const role = await guild.roles.fetch(VERIFIED_ROLE_ID).catch(() => null);
    if (!role) {
      console.error(`[verified-role] ${guild.name}: role not found`);
      continue;
    }
    const me = guild.members.me;
    const manageable = role.position < me.roles.highest.position;
    const canManage = me.permissions.has(PermissionFlagsBits.ManageRoles);
    console.log(
      `[verified-role] ${guild.name}: "${role.name}" pos ${role.position} | my top "${me.roles.highest.name}" pos ${me.roles.highest.position} | ManageRoles=${canManage} managed=${role.managed} hierarchy=${manageable} screening=${guild.features.includes('MEMBER_VERIFICATION_GATE_ENABLED')}`
    );
    if (!canManage || role.managed || !manageable) {
      await logBot(client, `⚠️ Verified role check failed in **${guild.name}**: ManageRoles=${canManage}, integration=${role.managed}, hierarchy=${manageable}.`);
    }
  }
}

async function backfillVerifiedRole(client) {
  const since = Date.now() - VERIFIED_BACKFILL_WINDOW_MS;
  for (const guild of client.guilds.cache.values()) {
    const members = await guild.members.fetch().catch((err) => {
      console.error(`[verified-role] could not fetch members of ${guild.name}:`, err.message);
      return null;
    });
    if (!members) continue;
    let added = 0;
    for (const member of members.values()) {
      if (member.user.bot) continue;
      if (!member.joinedTimestamp || member.joinedTimestamp < since) continue;
      if (member.roles.cache.has(VERIFIED_ROLE_ID)) continue;
      if (await assignVerifiedRole(member, 'verified role backfill (last 24h)', false)) added += 1;
    }
    if (added) console.log(`[verified-role] backfill added the role to ${added} member(s) in ${guild.name}`);
  }
}

// ---------- load commands ----------
const commands = new Map();
const prefixCommands = new Map();
const slashCommands = [];

const commandsPath = path.join(__dirname, 'commands');
if (fs.existsSync(commandsPath)) {
  for (const file of fs.readdirSync(commandsPath).filter((f) => f.endsWith('.js'))) {
    const cmd = require(path.join(commandsPath, file));
    if (!cmd || !cmd.name) continue;
    if (cmd.type === 'slash') {
      slashCommands.push(cmd);
      commands.set(cmd.name, cmd);
    } else {
      prefixCommands.set(cmd.name, cmd);
      if (cmd.aliases) cmd.aliases.forEach((a) => prefixCommands.set(a, cmd));
      // comando hibrido: tambien se registra como slash
      if (cmd.slash) {
        const slashData = { name: cmd.slash.name, description: cmd.slash.description };
        if (cmd.slash.options) slashData.options = cmd.slash.options;
        slashCommands.push({
          name: cmd.slash.name,
          data: slashData,
          executeSlash: cmd.executeSlash,
          hybrid: cmd,
        });
      }
    }
    console.log(`loaded command: ${cmd.name} (${cmd.type}${cmd.slash ? ' +slash' : ''})`);
  }
}
ctx.prefixCommands = prefixCommands;
ctx.slashCommands = slashCommands;

// ---------- ready ----------
client.once('ready', async () => {
  console.log(`logged in as ${client.user.tag}`);
  // Registro GLOBAL: asi los comandos aparecen en cualquier servidor.
  // No se usa defaultMemberPermissions: eso solo acepta PERMISOS (Administrador,
  // Kick members...) y el rol de soporte no los tiene, asi que Discord se los
  // ocultaba. La visibilidad se ajusta por servidor y por ROL con overwrites
  // (ver el bucle de guild.commands.permissions.set mas abajo).
  const PUBLIC_COMMANDS = new Set(['ask', 'level', 'leveltop']);
  const buildPayload = (c) => ({ ...c.data, dmPermission: false });

  // Los comandos se registran SOLO por servidor (bucle de abajo). Antes se
  // registraban tambien en global, y Discord enseñaba cada comando dos veces
  // en el selector (/key crear, /key crear, /key info, /key info...).
  // Se limpian los globales para que solo quede una copia de cada comando.
  try {
    await client.application.commands.set([]);
    console.log('comandos globales limpiados (asi no salen duplicados)');
  } catch (err) {
    console.error('error limpiando comandos globales:', err.message);
  }

  // Registro por servidor: instantaneo, evita esperar la propagacion global
  for (const guild of client.guilds.cache.values()) {
    try {
      await guild.commands.set(slashCommands.map(buildPayload));
      console.log(`slash commands registered in ${guild.name}`);
      // Visibilidad por rol: los comandos de staff se ocultan a @everyone y se
      // muestran al rol de soporte (whitelist). Los administradores los ven
      // siempre porque Discord ignora los overwrites para quien tiene Admin.
      const registered = await guild.commands.fetch();
      for (const cmd of registered.values()) {
        if (PUBLIC_COMMANDS.has(cmd.name)) continue;
        await guild.commands.permissions
          .set({
            command: cmd.id,
            permissions: [
              { id: guild.id, type: ApplicationCommandPermissionType.Role, permission: false },
              { id: WHITELIST_ROLE_ID, type: ApplicationCommandPermissionType.Role, permission: true },
            ],
          })
          .catch((err) => console.error(`  permissions ${cmd.name}: ${err.message}`));
      }
      console.log(`command visibility set in ${guild.name} (staff role ${WHITELIST_ROLE_ID})`);
    } catch (err) {
      console.error(`error registering commands in ${guild.name}:`, err.message);
    }
  }

  // rol buyer con cuenta atras: se da al crear la key, dura los dias de la key
  // y se quita solo al terminar. Se reanuda tras cada reinicio (ver keyroles.js)
  keyroles.start(client);

  // post warning in anti-bot trap channel if not already present
  try {
    const trapCh = await client.channels.fetch(ANTI_BOT_CHANNEL_ID).catch(() => null);
    if (trapCh) {
      const msgs = await trapCh.messages.fetch({ limit: 10 }).catch(() => null);
      const hasWarning = msgs && msgs.some((m) => m.author.id === client.user.id && m.content.includes('Do not write in this channel'));
      if (!hasWarning) {
        const warnMsg = await trapCh.send('⚠️ **Do not write in this channel.** Any message sent here will be automatically deleted and the user will be muted for 10 minutes. This channel is a trap for bots.');
        try { await warnMsg.pin(); } catch {}
      }
    }
  } catch (err) {
    console.error('anti-bot warning post failed:', err.message);
  }
  // Rol automatico al entrar DESACTIVADO: no se asigna el rol verificado ni
  // se rellena a los que ya estaban. Las funciones siguen abajo por si se
  // quiere reactivar, pero no se llaman.
  startStatusLoop(client);
  startTicketInactivity(client, WHITELIST_ROLE_ID);
  giveaway.startLoop(client);
  levels.init();
  roletemp.startLoop(client, logBot);
});

// ---------- auto verified role on join ----------
client.on('guildMemberAdd', async (member) => {
  // anti-raid primero: si estamos en raid, expulsa
  const r = await antiraid.onJoin(client, member).catch((err) => {
    console.error('anti-raid error:', err.message);
    return { raid: false, count: 0, blocked: false };
  });
  if (r.blocked) return;

  // Antes aqui se daba el rol verificado automaticamente. Desactivado.
});

// ---------- cerrar tickets de quien sale del servidor ----------
client.on('guildMemberRemove', async (member) => {
  try {
    const closed = await closeTicketsOfLeaver(member.guild, member.id, client);
    if (closed > 0) {
      await logBot(
        client,
        `🧹 Ticket(s) cerrado(s) automáticamente: ${member.user.tag} (${member.id}) salió del servidor (${closed} ticket/s).`
      );
    }
  } catch (err) {
    console.error('guildMemberRemove ticket cleanup failed:', err.message);
  }
});

client.on('guildMemberUpdate', async (oldMember, newMember) => {
  // ---------- boost detectado ----------
  // Discord no expone cuantos boosts puso cada usuario. Mantenemos un contador
  // propio y estimamos los nuevos por la diferencia del total del servidor.
  const wasBoosting = Boolean(oldMember.premiumSince);
  const isBoosting = Boolean(newMember.premiumSince);
  const wasCount = oldMember.guild.premiumSubscriptionCount ?? 0;
  const nowCount = newMember.guild.premiumSubscriptionCount ?? 0;

  if (!wasBoosting && isBoosting) {
    // dar el rol de booster personalizado
    try {
      if (!newMember.roles.cache.has(BOOSTER_ROLE_ID)) {
        await newMember.roles.add(BOOSTER_ROLE_ID, 'server boost');
        boostRoleGiven.add(newMember.id);
      }
    } catch (err) {
      console.error('no se pudo dar el rol de booster:', err.message);
      await logBot(
        client,
        `⚠️ **No pude dar el rol <@&${BOOSTER_ROLE_ID}>** a ${newMember.user.tag}.\n` +
          `Motivo: \`${err.message}\`\n` +
          `_Revisa que mi rol esté por encima del rol Booster y que tenga el permiso Gestionar roles._`
      ).catch(() => {});
    }

    const since = newMember.premiumSince
      ? Math.floor(newMember.premiumSinceTimestamp / 1000)
      : null;
    const level = newMember.guild.premiumTier ?? 0;

    // cuantos boosts ha anadido en esta accion (normalmente 1, pero puede ser 2+)
    boostCounter.set(newMember.id, (boostCounter.get(newMember.id) || 0) + 1);
    const personal = boostCounter.get(newMember.id);

    await logBot(
      client,
      `🚀 **NUEVO BOOST**\n` +
        `Usuario: ${newMember.user.tag} (${newMember.id})\n` +
        `Cuenta creada: ${fmtDate(newMember.user.createdAt)}\n` +
        `Boost desde: ${since ? `<t:${since}:R>` : 'ahora'}\n` +
        `**Este boost: 1** · Total de este usuario: **${personal}**\n` +
        `Boosts totales del servidor: **${nowCount}** · Nivel: **${level}**`
    ).catch(() => {});

    // agradecimiento publico en el canal del sistema si existe
    try {
      const sysChannel = newMember.guild.systemChannel;
      if (sysChannel) {
        const extra = personal > 1 ? ` (${personal} boosts seguidos, ¡crack!)` : '';
        await sysChannel
          .send(`🚀 ¡Gracias por el boost, ${newMember}!${extra} El servidor acaba de subir a **${nowCount}** boosts.`)
          .catch(() => {});
      }
    } catch {}
  }

  // el usuario sigue boosteando y el total subio: ha metido boosts extra
  if (wasBoosting && isBoosting && nowCount > wasCount) {
    const added = nowCount - wasCount;
    boostCounter.set(newMember.id, (boostCounter.get(newMember.id) || 1) + added);
    const personal = boostCounter.get(newMember.id);

    await logBot(
      client,
      `🚀 **BOOSTS EXTRA**\n` +
        `Usuario: ${newMember.user.tag} (${newMember.id})\n` +
        `**+${added}** boost(s) añadidos · Total de este usuario: **${personal}**\n` +
        `Boosts totales del servidor: **${nowCount}** · Nivel: **${newMember.guild.premiumTier ?? 0}**`
    ).catch(() => {});
  }

  // boost retirado
  if (wasBoosting && !isBoosting) {
    // quitar el rol de booster
    try {
      if (newMember.roles.cache.has(BOOSTER_ROLE_ID)) {
        await newMember.roles.remove(BOOSTER_ROLE_ID, 'boost removed');
      }
      boostRoleGiven.delete(newMember.id);
    } catch (err) {
      console.error('no se pudo quitar el rol de booster:', err.message);
    }

    const removed = Math.max(1, wasCount - nowCount);
    const personal = Math.max(0, (boostCounter.get(newMember.id) || 1) - removed);
    boostCounter.set(newMember.id, personal);

    await logBot(
      client,
      `💔 **BOOST RETIRADO**\n` +
        `Usuario: ${newMember.user.tag} (${newMember.id})\n` +
        `**-${removed}** boost(s) · Este usuario tenia **${personal}**\n` +
        `Boosts totales del servidor: **${newMember.guild.premiumSubscriptionCount ?? '?'}**`
    ).catch(() => {});
  }
});

// ---------- interactions ----------
client.on('interactionCreate', async (interaction) => {
  try {
    // foreign command usage -> mute
    if (interaction.isChatInputCommand() && interaction.applicationId && interaction.applicationId !== client.user.id) {
      const member = interaction.member;
      if (member && !isAdmin(member) && !hasAdminPerm(member)) {
        try { await member.timeout(60000, 'foreign command usage'); } catch (e) { console.error('timeout failed:', e.message); }
        try { await interaction.user.send('using commands from other servers here results in a 60 second mute.'); } catch {}
      }
      return;
    }

    // slash command dispatch
    if (interaction.isChatInputCommand()) {
      const cmd = commands.get(interaction.commandName);
      if (cmd) {
        await ctx.logBot(client, `Slash command /${interaction.commandName} used by ${interaction.user.tag} (${interaction.user.id}) in #${interaction.channel?.name || 'dm'}`);
        return cmd.execute(interaction, ctx);
      }
      // comando hibrido (existe como prefijo y como slash)
      const hybrid = slashCommands.find((c) => c.hybrid && c.name === interaction.commandName);
      if (hybrid) {
        await ctx.logBot(client, `Slash command /${interaction.commandName} used by ${interaction.user.tag} (${interaction.user.id}) in #${interaction.channel?.name || 'dm'}`);
        return hybrid.hybrid.executeSlash(interaction, ctx);
      }
    }

    // /key crear -> elegir el usuario que recibe el rol buyer
    // keyuser:<interactionId>  = key recien creada (se busca a quien pertenece)
    // keyuse:<KEY>             = key ya existente (/key asignar)
    if (interaction.isUserSelectMenu() && (interaction.customId.startsWith('keyuser:') || interaction.customId.startsWith('keyuse:'))) {
      if (!isAdmin(interaction.member) && !hasAdminPerm(interaction.member)) {
        return interaction.reply({ content: 'no permission.', ephemeral: true }).catch(() => {});
      }
      const [, tipo, valor] = interaction.customId.split(':');
      const user = interaction.users.first();
      if (!user) return interaction.update({ content: 'no elegiste a nadie.', components: [] }).catch(() => {});
      await interaction.deferUpdate().catch(() => {});

      let keys = [];
      if (tipo === 'keyuse') {
        keys = [valor];
      } else {
        // recupera las keys del embed original (bloque de codigo con una key por linea)
        const msg = interaction.message;
        const bloque = (msg.embeds[0]?.data?.description || '').replace(/```/g, '').trim();
        keys = bloque.split('\n').map((s) => s.trim()).filter((s) => /^THEYWARE-/.test(s));
      }
      if (!keys.length) return interaction.editReply({ content: '⚠️ no encontré las keys en el mensaje.', components: [] }).catch(() => {});

      const lines = [];
      const fallos = [];
      let rolOk = true;
      let dmOk = true;
      let hasta = 'sin límite';
      for (const k of keys) {
        try {
          const record = await pwf.getKey(k).then((r) => r.key);
          const res = await keyroles.bind(client, record, user.id, { username: user.username });
          const cuando = res.endMs ? `hasta ${keyroles.fmtDate(res.endMs)} (<t:${Math.floor(res.endMs / 1000)}:R>)` : 'sin límite';
          lines.push(`\`${k}\` → ${user} · ${cuando} · rol ${res.rol ? '✅' : '❌'} · dm ${res.dmOk ? '✅' : '❌'}`);
          if (!res.rol) { rolOk = false; fallos.push(`${k}: rol → ${(res.problemas[0] || 'no se pudo').slice(0, 150)}`); }
          if (!res.dmOk) { dmOk = false; fallos.push(`${k}: dm → ${res.dmError.slice(0, 150)}`); }
          if (res.endMs) hasta = `${keyroles.fmtDate(res.endMs)} (<t:${Math.floor(res.endMs / 1000)}:R>)`;
        } catch (err) {
          fallos.push(`${k}: ${err.message}`);
          console.error('[keyuser] fallo al dar buyer:', err.message);
        }
      }

      const embed = new EmbedBuilder()
        .setTitle(fallos.length ? '⚠️ Rol buyer con avisos' : '✅ Rol buyer activado')
        .setColor(fallos.length ? 0xed4245 : 0x57f287)
        .setDescription(lines.join('\n') || 'sin cambios')
        .setFooter({ text: 'el rol se quita solo cuando acabe la cuenta atrás' });
      if (fallos.length) embed.addFields({ name: 'Fallos', value: fallos.join('\n').slice(0, 1000) });

      // log de la asignacion en el canal de keys
      const buyerMember = await interaction.guild.members.fetch(user.id).catch(() => null);
      keylog
        .keyAssigned({
          guild: interaction.guild,
          staff: interaction.user,
          staffMember: interaction.member,
          buyer: user,
          buyerMember,
          keys,
          hasta,
          rolOk,
          dmOk,
          avisos: fallos,
        })
        .catch((err) => console.error('[keylog] asignar:', err.message));

      return interaction.editReply({ content: ' ', embeds: [embed], components: [] }).catch(() => {});
    }

    // giveaway buttons
    if (interaction.isButton() && interaction.customId.startsWith('gw_')) {
      const handled = await giveaway.handleButton(interaction).catch((err) => {
        console.error('giveaway button error:', err.message);
        return false;
      });
      if (handled) return;
    }

    // afk toggle buttons
    if (interaction.isButton() && (interaction.customId === 'afk_enable' || interaction.customId === 'afk_disable')) {
      const guildId = ctx.afkGuilds.get(interaction.user.id);
      if (interaction.customId === 'afk_enable') {
        ctx.afkState.set(interaction.user.id, { mentioners: new Set(), originalNick: null });
        // change nickname to append @afk
        if (guildId) {
          try {
            const guild = await client.guilds.fetch(guildId);
            const member = await guild.members.fetch(interaction.user.id);
            if (member.manageable) {
              const original = member.nickname; // null if no custom nick
              ctx.afkState.get(interaction.user.id).originalNick = original;
              const base = original || member.user.username;
              await member.setNickname(`${base} @afk`.slice(0, 32), 'afk enabled');
            }
          } catch (err) {
            console.error('afk nickname set failed:', err.message);
          }
        }
        return interaction.reply({ content: 'AFK enabled. Anyone who mentions you will be warned; repeated mentions will be muted. Your nickname has been updated.', ephemeral: true });
      }
      // disable
      const state = ctx.afkState.get(interaction.user.id);
      if (guildId) {
        try {
          const guild = await client.guilds.fetch(guildId);
          const member = await guild.members.fetch(interaction.user.id);
          if (member.manageable) {
            await member.setNickname(state?.originalNick ?? null, 'afk disabled');
          }
        } catch (err) {
          console.error('afk nickname revert failed:', err.message);
        }
      }
      ctx.afkState.delete(interaction.user.id);
      return interaction.reply({ content: 'AFK disabled. Your nickname has been restored.', ephemeral: true });
    }

    // button: open ticket
    if (interaction.isButton() && interaction.customId === 'open_ticket') {
      await interaction.deferReply({ ephemeral: true });
      const user = interaction.user;
      const guild = interaction.guild;
      const existing = guild.channels.cache.find(
        (c) => c.parentId === TICKET_CATEGORY_ID && c.name === `ticket-${user.id}`
      );
      if (existing) {
        return interaction.editReply({ content: `you already have an open ticket: <#${existing.id}>` });
      }
      const adminRoles = guild.roles.cache.filter((r) => r.permissions.has(PermissionFlagsBits.Administrator));
      const overwrites = [
        { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks] },
        { id: WHITELIST_ROLE_ID, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.AttachFiles] },
        { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels] },
      ];
      for (const r of adminRoles.values()) {
        overwrites.push({ id: r.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageMessages] });
      }
      const channel = await guild.channels.create({
        name: `ticket-${user.id}`,
        type: ChannelType.GuildText,
        parent: TICKET_CATEGORY_ID,
        topic: `userId:${user.id}`,
        permissionOverwrites: overwrites,
      });
      const openEmbed = new EmbedBuilder()
        .setTitle(`Ticket — ${user.username}`)
        .setDescription(`Support will be with you shortly. <@&${WHITELIST_ROLE_ID}>`)
        .addFields(
          { name: 'Opened by', value: `${user} (${user.id})`, inline: true },
          { name: 'Created', value: fmtDate(new Date()), inline: true },
        )
        .setColor(0x57F287);
      const btnRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('claim_ticket').setLabel('Claim').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('close_ticket').setLabel('Close').setStyle(ButtonStyle.Danger),
      );
      await channel.send({ content: `<@&${WHITELIST_ROLE_ID}>`, embeds: [openEmbed], components: [btnRow] });
      registerTicket(channel, user.id);
      return interaction.editReply({ content: `ticket created: <#${channel.id}>` });
    }

    // button: claim
    if (interaction.isButton() && interaction.customId === 'claim_ticket') {
      if (!isAdmin(interaction.member)) {
        return interaction.reply({ content: 'Only administrators can close the ticket.', ephemeral: true });
      }
      const channel = interaction.channel;
      if (claimedBy.has(channel.id)) {
        return interaction.reply({ content: `already claimed by <@${claimedBy.get(channel.id)}>.`, ephemeral: true });
      }
      claimedBy.set(channel.id, interaction.user.id);
      const embed = new EmbedBuilder()
        .setTitle('Ticket Claimed')
        .setDescription(`claimed by ${interaction.user}.`)
        .setColor(0xFEE75C);
      return interaction.reply({ embeds: [embed] });
    }

    // button: close (open modal)
    if (interaction.isButton() && interaction.customId === 'close_ticket') {
      if (!isAdmin(interaction.member)) {
        return interaction.reply({ content: 'Only administrators can close the ticket.', ephemeral: true });
      }
      const modal = new ModalBuilder()
        .setCustomId('close_reason_modal')
        .setTitle('Close Ticket')
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('reason')
              .setLabel('Reason for closing')
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMinLength(1)
              .setMaxLength(1000)
          )
        );
      return interaction.showModal(modal);
    }

    // modal: close reason
    if (interaction.isModalSubmit() && interaction.customId === 'close_reason_modal') {
      if (!isAdmin(interaction.member)) {
        return interaction.reply({ content: 'Only administrators can close the ticket.', ephemeral: true });
      }
      const reason = interaction.fields.getTextInputValue('reason').trim();
      if (!reason) return interaction.reply({ content: 'a reason is required.', ephemeral: true });

      await interaction.deferReply({ ephemeral: true });
      const channel = interaction.channel;
      const userId = (channel.topic || '').match(/userId:(\d+)/)?.[1];
      const user = userId ? await client.users.fetch(userId).catch(() => null) : null;
      const createdAt = channel.createdAt;
      const closedAt = new Date();

      const logChannel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
      if (logChannel) {
        const logEmbed = new EmbedBuilder()
          .setTitle('Ticket Closed')
          .addFields(
            { name: 'Ticket', value: channel.name, inline: true },
            { name: 'Opened by', value: user ? `${user.tag} (${user.id})` : (userId || 'unknown'), inline: true },
            { name: 'Closed by', value: `${interaction.user.tag} (${interaction.user.id})`, inline: true },
            { name: 'Claimed by', value: claimedBy.has(channel.id) ? `<@${claimedBy.get(channel.id)}>` : 'not claimed', inline: true },
            { name: 'Created', value: fmtDate(createdAt), inline: true },
            { name: 'Closed', value: fmtDate(closedAt), inline: true },
            { name: 'Reason', value: reason },
          )
          .setColor(0xED4245)
          .setTimestamp(closedAt);
        await logChannel.send({ embeds: [logEmbed] });
      }
      claimedBy.delete(channel.id);
      await interaction.editReply({ content: 'ticket closed. channel will be deleted shortly.' });
      await new Promise((r) => setTimeout(r, 3000));
      await channel.delete('ticket closed').catch(() => {});
    }
  } catch (err) {
    console.error('interaction error:', err);
    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: `error: ${err.message}` });
      } else {
        await interaction.reply({ content: `error: ${err.message}`, ephemeral: true });
      }
    } catch {}
  }
});

// ---------- messages ----------
client.on('messageCreate', async (msg) => {
  if (msg.author.bot || !msg.guild) return;

  const member = msg.member;

  // ----- ticket inactivity tracking -----
  trackMessage(msg.channel, member, WHITELIST_ROLE_ID, null);

  // ----- niveles (no cuenta comandos ni canales de tickets) -----
  if (!msg.content.startsWith(PREFIX) && msg.channel.parentId !== TICKET_CATEGORY_ID) {
    const res = levels.addMessage(msg.author.id, msg.content);
    if (res && res.levelUp) {
      const p = levels.progress(res.user);
      const reached = res.to >= levels.REWARD_LEVEL && !res.user.rewardClaimed;

      const embed = new EmbedBuilder()
        .setAuthor({
          name: msg.author.username,
          iconURL: msg.author.displayAvatarURL({ size: 128 }),
        })
        .setTitle(reached ? '🎁 ¡RECOMPENSA DESBLOQUEADA!' : '⬆️ ¡Subida de nivel!')
        .setDescription(
          reached
            ? `${msg.author} ha alcanzado el **nivel ${res.to}**

` +
              `🏆 **2 semanas de key** del producto <#1571415999163404298>
` +
              `_Abre un ticket para reclamarla._`
            : `${msg.author} ha subido al **nivel ${res.to}**

` +
              `**XP:** ${res.user.xp} · **Mensajes:** ${res.user.messages}
` +
              `Siguiente nivel: ${p.into}/${p.need} ${levels.bar(p.percent)}`
        )
        .setColor(reached ? 0xF1C40F : 0x5865F2)
        .setTimestamp();

      msg.channel.send({ embeds: [embed] }).catch(() => {});
    }
  }

  // ----- anti-bot trap channel -----
  if (msg.channel.id === ANTI_BOT_CHANNEL_ID) {
    const content = msg.content || '(no text)';
    const createdAt = new Date();
    const isAdmin = member && member.permissions.has(PermissionFlagsBits.Administrator);
    try { await msg.delete(); } catch {}
    if (member && !isAdmin) {
      try { await member.timeout(10 * 60 * 1000, 'anti-bot trap channel'); }
      catch (err) { console.error('anti-bot mute failed:', err.message); }
    }
    await logBot(
      client,
      `🤖 **Anti-bot trap triggered**\n` +
      `User: ${msg.author.tag} (${msg.author.id})\n` +
      `Message: ${content.slice(0, 500)}\n` +
      `Time: ${createdAt.toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'medium' })}\n` +
      `Action: message deleted${isAdmin ? '' : ', muted 10 min'}`
    );
    return;
  }

  // afk: auto-disable when the afk user speaks
  if (ctx.afkState.has(msg.author.id) && msg.content && !msg.content.startsWith(PREFIX)) {
    const state = ctx.afkState.get(msg.author.id);
    const guildId = ctx.afkGuilds.get(msg.author.id);
    if (guildId) {
      try {
        const guild = await client.guilds.fetch(guildId);
        const member = await guild.members.fetch(msg.author.id);
        if (member.manageable) await member.setNickname(state?.originalNick ?? null, 'afk auto-disabled');
      } catch {}
    }
    ctx.afkState.delete(msg.author.id);
    try { await msg.reply({ content: 'AFK disabled (you sent a message).', ephemeral: true }); } catch {}
  }

  // afk: warn/mute on mention
  if (msg.mentions.users.size > 0) {
    for (const [mentionedId] of msg.mentions.users) {
      const afk = ctx.afkState.get(mentionedId);
      if (!afk || mentionedId === msg.author.id) continue;
      if (ctx.isAdmin(member) || hasAdminPerm(member)) continue;
      const generic = 'This user is currently AFK. Please do not mention them.';
      if (afk.mentioners.has(msg.author.id)) {
        try {
          await member.timeout(60000, 'afk mention repeat');
          try { await msg.author.send('you have been muted for 60 seconds for repeatedly mentioning an AFK user.'); } catch {}
        } catch (err) {
          console.error('afk mute failed:', err.message);
        }
      } else {
        afk.mentioners.add(msg.author.id);
        try { await msg.author.send(generic); } catch {
          const m = await msg.channel.send(`${msg.author}, ${generic}`).catch(() => null);
          if (m) setTimeout(() => m.delete().catch(() => {}), 5000);
        }
      }
    }
  }

  // anti-link filter
  if (member && !isAdmin(member) && !hasAdminPerm(member) && containsLink(msg.content)) {
    try { await msg.delete(); } catch {}
    const warnText = 'your message was removed for containing a link. repeated offences result in a 60 second mute.';
    try { await msg.author.send(warnText); }
    catch {
      const m = await msg.channel.send(`${msg.author}, ${warnText}`).catch(() => null);
      if (m) setTimeout(() => m.delete().catch(() => {}), 5000);
    }
    const current = warnings.get(msg.author.id) || 0;
    const newCount = current + 1;
    if (newCount >= 2) {
      try {
        await member.timeout(60000, 'auto-mute: link warnings');
        warnings.delete(msg.author.id);
        const muteText = 'you have been muted for 60 seconds due to repeated link warnings.';
        try { await msg.author.send(muteText); }
        catch {
          const m = await msg.channel.send(`${msg.author}, ${muteText}`).catch(() => null);
          if (m) setTimeout(() => m.delete().catch(() => {}), 5000);
        }
      } catch (err) {
        console.error('mute failed:', err.message);
        warnings.set(msg.author.id, newCount);
      }
    } else {
      warnings.set(msg.author.id, newCount);
    }
    return;
  }

  // ----- opencode promo -----
  if (/\bopencode\b/i.test(msg.content || '')) {
    const embed = new EmbedBuilder()
      .setTitle('Opencode')
      .setColor(0x5865F2)
      .setDescription(`${msg.author}`)
      .addFields(
        {
          name: '🇺🇸 English',
          value:
            'I see you mentioned "Opencode". You\'re referring to our product <#1542299195145330829>.\n\n' +
            'It\'s a product we currently sell, made for those who want to use AI for other types of functions — **"not legal"** ones or those that contain filters.\n\n' +
            'With our product you\'ll be able to work on **"illegal" projects without problems**, plus it has an **"Unlimited AI"** section to use it all the time without usage limits.\n\n' +
            'If you want to buy it or have any questions or problems, don\'t hesitate to open a ticket in <#1447234427083161810>.',
        },
        {
          name: '🇪🇸 Español',
          value:
            'Vi que mencionaste "Opencode". Te refieres a nuestro producto <#1542299195145330829>.\n\n' +
            'Es un producto que actualmente vendemos, hecho para aquellos que quieren usar la IA para otro tipo de funciones **"no legales"** o que contienen filtros.\n\n' +
            'Con nuestro producto podrás trabajar con proyectos **"ilegales" sin problemas**, además de tener un apartado de **"Unlimited IA"** para estar todo el rato usándola sin límite de usos.\n\n' +
            'Si quieres comprarla o tienes algún tipo de duda o problema, no dudes en abrir ticket en <#1447234427083161810>.',
        },
      )
      .setFooter({ text: 'Opencode' })
      .setTimestamp();
    try {
      await msg.channel.send({ content: `${msg.author}`, embeds: [embed] });
    } catch (err) {
      console.error('opencode promo send failed:', err.message);
    }
  }
  const args = msg.content.slice(PREFIX.length).trim().split(/\s+/);
  const cmdName = (args.shift() || '').toLowerCase();
  const cmd = prefixCommands.get(cmdName);
  if (cmd) {
    await ctx.logBot(client, `Prefix command !${cmdName} used by ${msg.author.tag} (${msg.author.id}) in #${msg.channel.name}`);
    await cmd.execute(msg, args, ctx);
  }
});

// ---------- conexion con Discord ----------
// Cuanto tiempo lleva el bot conectado. Si se queda colgado (gateway muerto
// pero el proceso vivo) el autoping reinicia el proceso.
let readySince = 0;
let readyTimer = null;
const HEARTBEAT_EVERY = 30 * 1000;
const HEARTBEAT_STALE_MS = 2 * 60 * 1000;

function markReady() {
  readySince = Date.now();
  clearTimeout(readyTimer);
  readyTimer = null;
}

function markDown() {
  readySince = 0;
  // En el VPS el watchdog ya NO mata el proceso: solo reconecta. El proceso debe
  // seguir vivo para no perder el estado en memoria (p. ej. el mensaje original
  // de los botones de /key, que hacía que 'asignar buyer' y /ban fallaran con
  // 'Unknown interaction' tras cada reinicio). Aqui la tarea de Windows relanza
  // el bot si el proceso muere de verdad.
  if (readyTimer) return;
  readyTimer = setTimeout(() => {
    console.error('[gateway] sigue desconectado 3 min: forzando reconexion');
    if (client.isReady()) {
      markReady();
      return;
    }
    try {
      if (client.ws) client.ws.destroy();
      client.login(process.env.TOKEN).catch((err) => console.error('[gateway] relogin:', err.message));
    } catch (err) {
      console.error('[gateway] no pude reconectar:', err.message);
    }
  }, 2 * 60 * 1000);
}

client.on('ready', markReady);
client.on('error', markDown);
client.ws.on('close', markDown);

async function loginWithRetry(attempt = 1) {
  if (!process.env.TOKEN) {
    console.error('[login] falta la variable de entorno TOKEN');
    process.exit(1);
  }
  console.log(`[login] intento ${attempt}: arrancando login (token len ${String(process.env.TOKEN).length})`);
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('login timeout 45s')), 45000));
  try {
    await Promise.race([client.login(process.env.TOKEN), timeout]);
    console.log(`[login] conectado como ${client.user.tag}`);
  } catch (err) {
    gwDiag.loginError = err.message;
    gwDiag.intentos = attempt;
    console.error(`[login] intento ${attempt} fallido: ${err.message}`);
    const tokenError = /token|unauthorized|invalid|401/i.test(err.message || '');
    if (tokenError || attempt >= 5) {
      console.error('[login] token invalido o demasiados fallos: salgo para que Render marque el deploy como fallido');
      process.exit(1);
    }
    setTimeout(() => loginWithRetry(attempt + 1), 15000 * attempt);
  }
}

// Guardia de instancia unica: Discord solo mantiene una sesion de gateway por
// token. Si otro despliegue ya esta conectado, este proceso se queda sirviendo
// /health sin loguearse para no tirar al que ya funciona (se pelean y ninguno
// queda arriba). Se desactiva con GUARD_URL='' si hace falta forzar el login.
// Opt-in: solo se revisa si se define GUARD_URL en el entorno.
const GUARD_URL = process.env.GUARD_URL || '';

async function otroInstanciaViva() {
  if (!GUARD_URL) return false;
  try {
    const res = await fetch(GUARD_URL, { signal: AbortSignal.timeout(15000) });
    const j = await res.json();
    return Boolean(j && j.discordReady);
  } catch {
    return false;
  }
}

(async () => {
  if (await otroInstanciaViva()) {
    console.warn(`[guard] otra instancia ya esta conectada en ${GUARD_URL}; no me logueo`);
    return;
  }
  loginWithRetry();
})();

// health endpoint
// contadores del autoping (se ven en /health para comprobar que el bot se
// esta manteniendo vivo solo, sin depender de nadie de fuera)
const keepAliveStats = { pings: 0, fallos: 0, ultimo: 0, ultimoOk: 0 };

const app = express();
const PORT = process.env.PORT || 3000;
app.get('/', (req, res) => res.status(200).send('ok'));
app.get('/health', (req, res) =>
  res.status(200).json({
    status: client.isReady() ? 'alive' : 'discord-disconnected',
    discordReady: client.isReady(),
    uptime: process.uptime(),
    ping: Math.round(client.ws.ping),
    guilds: client.guilds.cache.size,
    rev: (process.env.RENDER_GIT_COMMIT || '').slice(0, 7),
    start: new Date(Date.now() - process.uptime() * 1000).toISOString(),
    ws: client.ws.status,
    gw: gwDiag,
    log: logBuffer.slice(-30),
    autoping: {
      url: KEEP_ALIVE_URL,
      cadaMin: KEEP_ALIVE_INTERVAL / 60000,
      pings: keepAliveStats.pings,
      fallos: keepAliveStats.fallos,
      ultimo: keepAliveStats.ultimo ? new Date(keepAliveStats.ultimo).toISOString() : null,
      ultimoOk: keepAliveStats.ultimoOk ? new Date(keepAliveStats.ultimoOk).toISOString() : null,
    },
  })
);
// diagnostico de red desde dentro del contenedor: DNS, TCP y HTTPS contra
// discord.com, con tiempos. Sirve para ver donde se cuelga el login sin shell.
app.get('/nettest', async (req, res) => {
  const out = {};
  const t0 = Date.now();
  // DNS
  try {
    const dns = require('dns').promises;
    const addrs = await dns.lookup('discord.com', { all: true });
    out.dns = { ok: true, ms: Date.now() - t0, addrs: addrs.map(a => a.address) };
  } catch (e) { out.dns = { ok: false, ms: Date.now() - t0, err: e.message }; }
  // TCP 443
  const t1 = Date.now();
  try {
    await new Promise((ok, fail) => {
      const net = require('net');
      const s = net.connect(443, 'gateway.discord.gg');
      s.setTimeout(8000);
      s.once('connect', () => { s.destroy(); ok(); });
      s.once('timeout', () => { s.destroy(); fail(new Error('tcp timeout 8s')); });
      s.once('error', fail);
    });
    out.tcp = { ok: true, ms: Date.now() - t1 };
  } catch (e) { out.tcp = { ok: false, ms: Date.now() - t1, err: e.message }; }
  // HTTPS fetch (lo mismo que cuelga en el login)
  const t2 = Date.now();
  try {
    const r = await fetch('https://discord.com/api/v10/gateway', { signal: AbortSignal.timeout(10000) });
    out.fetch = { ok: r.ok, status: r.status, ms: Date.now() - t2, body: await r.text() };
  } catch (e) { out.fetch = { ok: false, ms: Date.now() - t2, err: e.message }; }
  // HTTPS via undici Agent directo (descarta interceptores de fetch)
  const t3 = Date.now();
  try {
    const { request } = require('undici');
    const r2 = await request('https://discord.com/api/v10/gateway', { signal: AbortSignal.timeout(10000) });
    const body = await r2.body.text();
    out.undici = { ok: true, status: r2.statusCode, ms: Date.now() - t3, body };
  } catch (e) { out.undici = { ok: false, ms: Date.now() - t3, err: e.message }; }
  res.status(200).json(out);
});
const httpServer = app.listen(PORT, () => console.log(`health server on ${PORT}`));
httpServer.on('error', (err) => console.error('[http] error:', err.message));

// cada 30 s: si el gateway no responde, se fuerza la reconexion

// ---------- autoping / keep-alive ----------
// Render (plan free) duerme el servicio a los ~15 min sin trafico entrante.
// Este bucle se llama a si mismo cada 5 min para que Render lo siga viendo vivo
// y, de paso, revisa que la conexion con Discord siga bien: si el gateway se
// queda colgado, reconecta; si no vuelve, reinicia el proceso para que Render
// lo levante de cero (asi el bot nunca se queda "medio dormido").
const KEEP_ALIVE_URL = process.env.KEEP_ALIVE_URL || 'https://bot-de-discord-vf3x.onrender.com/health';
const KEEP_ALIVE_INTERVAL = 3 * 60 * 1000; // 3 min (Render duerme a los 15)

let lastPingOk = true;
let lastHeartbeatAt = Date.now();
setInterval(() => {
  // el ping negativo significa que discord.js no recibe latidos: se cuenta como caido
  if (client.ws.ping >= 0) lastHeartbeatAt = Date.now();
}, 15 * 1000);

async function checkGateway() {
  if (!client.isReady()) {
    markDown();
    return false;
  }
  // el heartbeat de discord.js sube si el gateway responde; si se queda en -1
  // o la conexion lleva rato sin estar lista, se fuerza reconexion
  const ping = Math.max(0, Math.round(client.ws.ping));
  if (client.ws.status !== 0) {
    console.warn(`[autoping] gateway en estado ${client.ws.status}: reconectando`);
    try { client.ws.destroy(); } catch {}
    return false;
  }
  if (Date.now() - lastHeartbeatAt > HEARTBEAT_STALE_MS) {
    console.warn('[autoping] sin latido del gateway: reconectando');
    try { client.ws.destroy(); } catch {}
    return false;
  }
  return true;
}

async function selfPing() {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch(KEEP_ALIVE_URL, { signal: controller.signal, cache: 'no-store' });
    lastPingOk = res.ok;
    keepAliveStats.pings += 1;
    keepAliveStats.ultimo = Date.now();
    if (res.ok) keepAliveStats.ultimoOk = Date.now();
    else {
      keepAliveStats.fallos += 1;
      console.warn(`[autoping] respuesta ${res.status} de ${KEEP_ALIVE_URL}`);
    }
  } catch (err) {
    lastPingOk = false;
    keepAliveStats.pings += 1;
    keepAliveStats.fallos += 1;
    keepAliveStats.ultimo = Date.now();
    console.error('[autoping] no pude hacerme ping:', err.message);
  } finally {
    clearTimeout(t);
  }
  await checkGateway();
}

function startKeepAlive() {
  async function tick() {
    await selfPing();
    const conectado = client.isReady() ? `${Math.floor((Date.now() - readySince) / 1000)} s conectado` : 'DESCONECTADO';
    console.log(`[autoping] ok=${lastPingOk} discord=${conectado} ping=${Math.max(0, Math.round(client.ws.ping))}ms`);
  }
  setTimeout(tick, 20 * 1000);
  setInterval(tick, KEEP_ALIVE_INTERVAL);
  console.log(`[autoping] activo -> ${KEEP_ALIVE_URL} cada ${KEEP_ALIVE_INTERVAL / 60000} min + revision del gateway cada ${HEARTBEAT_EVERY / 1000} s`);
}

startKeepAlive();

// revision del gateway cada 30 s, independiente del ping externo
setInterval(() => {
  checkGateway().catch((err) => console.error('[gateway] revision:', err.message));
}, HEARTBEAT_EVERY);
