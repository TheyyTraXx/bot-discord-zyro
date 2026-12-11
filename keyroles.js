// Relacion entre una key del panel y el usuario de Discord que la compró.
//
// El rol buyer se da EN CUANTO se crea la key (el cliente no necesita canjearla
// ni descargar nada) y dura exactamente los dias que valga la key: cada key
// cuenta su propio contador desde el momento en que se creo. Cuando el contador
// llega a cero se le quita el rol, aunque el tiempo de la key siga sin gastarse
// (el tiempo del panel solo corre cuando el usuario entra en la app).
//
// Para que nada se pierda cuando Render reinicia el bot, el vencimiento se
// guarda DOS veces:
//   1. en el propio panel (campo note: "[D] Discord:<id> D:30 fin:<fecha>")
//   2. en un archivo (DATA_DIR o .data/keyroles.json) como copia rapida
// Al arrancar, si la copia local no esta, se reconstruye leyendo el panel.

const fs = require('fs');
const path = require('path');
const pwf = require('./pwf');

const BUYER_ROLE_ID = '1554506691486294109';
const PRODUCT_CHANNEL_ID = '1571415999163404298';
const LOADER_CHANNEL_ID = '1571760497718722630';
const TUTORIAL_CHANNEL_ID = '1574177906421276914';
const SUPPORT_CHANNEL_ID = '1447234427083161810';
const OWNER_RE = /^discord:(\d{17,20})$/;
const NOTE_OWNER_RE = /Discord:(\d{17,20})/;
const NOTE_END_RE = /fin:(\d{4}-\d{2}-\d{2})/;
const SYNC_EVERY = 60 * 1000;

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '.data');
const FILE = path.join(DATA_DIR, 'keyroles.json');

const day = 24 * 60 * 60 * 1000;

// key -> { userId, createdAt, expiresAt }
let bindings = {};

function load() {
  try {
    bindings = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {};
  } catch {
    bindings = {};
  }
  return Object.keys(bindings).length;
}

function save() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(bindings, null, 2));
  } catch (err) {
    console.error('[keyroles] no pude guardar la copia local:', err.message);
  }
}

function ownerId(record) {
  const m = OWNER_RE.exec(String((record && record.customer_contact) || '').trim());
  return m ? m[1] : null;
}

function noteOwner(record) {
  const m = NOTE_OWNER_RE.exec(String((record && record.note) || ''));
  return m ? m[1] : null;
}

// la key da rol si esta sin canjear, activa o en pausa
function keepAccess(key) {
  return key.status === 'unused' || key.status === 'active' || key.status === 'paused';
}

function fmtDate(ms) {
  return new Date(ms).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
}

// "3 d 4 h 12 min"
function fmtLeft(ms) {
  if (ms === Infinity) return 'para siempre';
  if (ms <= 0) return 'terminado';
  const m = Math.floor(ms / 60000) % 60;
  const h = Math.floor(ms / 3600000) % 24;
  const d = Math.floor(ms / day);
  return `${d} d ${h} h ${m} min`;
}

// texto de la nota: marca el dueño y la fecha de fin dentro del propio panel
function buildNote(record, owner, endMs, duration) {
  const old = String((record && record.note) || '');
  const tag = `[D] Discord:${owner} D:${duration} `;
  if (old.includes('[D]')) {
    return endMs ? old.replace(NOTE_END_RE, `fin:${new Date(endMs).toISOString().slice(0, 10)}`) : old;
  }
  const rest = old && !NOTE_OWNER_RE.test(old) ? old.replace(/\s+/g, ' ').trim() : '';
  const end = endMs ? `fin:${new Date(endMs).toISOString().slice(0, 10)} ` : '';
  return `${tag}${end}${rest}`.trim().slice(0, 200);
}

async function listAllKeys() {
  const all = [];
  let offset = 0;
  for (let page = 0; page < 10; page++) {
    const out = await pwf.listKeys({ limit: 100, offset });
    const keys = out.keys || [];
    all.push(...keys);
    if (keys.length < 100) break;
    offset += keys.length;
    if (offset >= (out.total || 0)) break;
  }
  return all;
}

// manda un DM al comprador (si tiene los privados abiertos)
async function dm(client, userId, content) {
  const user = await client.users.fetch(userId);
  await user.send(content);
  return true;
}

// mensaje privado que recibe el comprador con su key y los accesos
function dmText(key, b, title) {
  const fin = b && b.expiresAt ? `<t:${Math.floor(b.expiresAt / 1000)}:F> (<t:${Math.floor(b.expiresAt / 1000)}:R>)` : 'sin límite';
  const duracion = b && b.expiresAt ? `${b.duration} días` : 'lifetime';
  return [
    title ? `**${title}**` : '**¡Bienvenido a TheyWare!** 👋',
    '',
    '🔑 **Tu key** (no la compartas con nadie):',
    '```',
    key,
    '```',
    `⏳ **Duración de la key:** ${duracion}`,
    `🗓️ **Termina:** ${fin}`,
    `👤 **Tu rol buyer** está activo hasta esa fecha y luego se quita solo.`,
    '',
    `📦 Producto: <#${PRODUCT_CHANNEL_ID}>`,
    `⬇️ **Loader**: descárgalo en <#${LOADER_CHANNEL_ID}>`,
    `🎬 **Tutorial paso a paso**: <#${TUTORIAL_CHANNEL_ID}>`,
    '',
    `Sigue bien las instrucciones para evitar **baneos**. Cualquier duda abre <#${SUPPORT_CHANNEL_ID}>.`,
    '',
    '¡Gracias! 💙',
  ].join('\n');
}

// añade el rol buyer y crea el contador de esa key
async function bind(client, record, userId, opts) {
  opts = opts || {};
  const key = record.key;
  const now = Date.now();
  const created = Date.parse(record.created_at || '') || now;
  const duration = record.lifetime ? null : Number(record.duration) || 0;
  const endMs = opts.endMs || (record.lifetime ? null : created + duration * day);

  bindings[key] = { userId, createdAt: created, expiresAt: endMs, duration, lifetime: !!record.lifetime };
  const expired = endMs && endMs <= now;
  if (expired) bindings[key].notified = true; // ya vencida: no reavisar tras cada reinicio
  save();

  const note = buildNote(record, userId, endMs, duration);
  if (record.note !== note) {
    await pwf.updateKey(key, { note, customer_contact: `discord:${userId}`, customer_name: opts.username || record.customer_name || '' }).catch((err) =>
      console.error('[keyroles] no pude guardar en el panel:', err.message)
    );
  }

  // rol buyer en todos los servidores donde este el usuario; se devuelve el
  // resultado real para poder avisar en Discord si falla (permisos, jerarquia...)
  // Si la key ya esta vencida NO se re-anade: antes cada reinicio lo volvia a
  // poner y un minuto despues se quitaba + DM, en bucle.
  let ok = false;
  const problemas = [];
  if (expired && !opts.force) {
    console.log(`[keyroles] key ${key} ya vencida: no re-anado el rol buyer`);
  } else {
    for (const guild of client.guilds.cache.values()) {
      const member = await guild.members
        .fetch({ user: userId, force: true })
        .catch((err) => {
          problemas.push(`${guild.name}: ${err.message}`);
          return null;
        });
      if (!member) continue;
      if (member.roles.cache.has(BUYER_ROLE_ID)) {
        ok = true;
        continue;
      }
      try {
        await member.roles.add(BUYER_ROLE_ID, `buyer: key ${key}`);
        ok = true;
        console.log(`[keyroles] rol buyer dado a ${member.user.tag} (${key})`);
      } catch (err) {
        problemas.push(`${guild.name}: ${err.message}`);
        console.error('[keyroles] no pude dar el rol:', err.message);
      }
    }
  }

  // DM con la key y los accesos + resultado que se le enseña al staff
  let dmOk = true;
  let dmError = '';
  if (!opts.silent) {
    try {
      await dm(client, userId, dmText(key, bindings[key]));
    } catch (err) {
      dmOk = false;
      dmError = err.message;
    }
  }

  return { endMs, rol: ok, problemas, dmOk, dmError };
}

// quita el rol buyer si al usuario no le queda ninguna key con contador vivo
// devuelve si REALMENTE se quito el rol (removed) y si algun servidor fallo (pending)
async function removeIfExpired(client, userId, reason) {
  const now = Date.now();
  const still = Object.values(bindings).some((b) => b.userId === userId && (!b.expiresAt || b.expiresAt > now));
  if (still) return { removed: false, pending: false };
  let removed = false;
  let pending = false;
  for (const guild of client.guilds.cache.values()) {
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member || !member.roles.cache.has(BUYER_ROLE_ID)) continue;
    try {
      await member.roles.remove(BUYER_ROLE_ID, reason || 'buyer: tiempo de la key agotado');
      removed = true;
      console.log(`[keyroles] rol buyer quitado a ${member.user.tag}`);
    } catch (err) {
      pending = true;
      console.error('[keyroles] no pude quitar el rol:', err.message);
    }
  }
  return { removed, pending };
}

function timeLeft(key) {
  const b = bindings[key];
  if (!b) return null;
  if (!b.expiresAt) return Infinity;
  return b.expiresAt - Date.now();
}

async function sync(client) {
  const keys = await listAllKeys();
  const alive = new Set();
  let changed = 0;
  const now = Date.now();

  for (const record of keys) {
    const userId = ownerId(record) || noteOwner(record);
    if (!userId) continue;
    alive.add(record.key);

    // la key se borro del panel o ya no vale -> fuera contador y rol
    if (!keepAccess(record)) {
      delete bindings[record.key];
      save();
      continue;
    }

    if (!bindings[record.key]) {
      // el bot se reinicio y perdio la copia local: se recupera del panel
      const created = Date.parse(record.created_at || '') || now;
      const guess = created + (Number(record.duration) || 0) * day;
      const m = NOTE_END_RE.exec(String(record.note || ''));
      const endMs = record.lifetime ? null : m && Number.isFinite(Date.parse(m[1])) ? Date.parse(m[1]) + day - 1 : guess;
      await bind(client, record, userId, { endMs, username: record.customer_name, silent: true }).catch((err) =>
      console.error('[keyroles] no pude recuperar el rol:', err.message)
    );
      changed += 1;
      continue;
    }

    if (bindings[record.key].userId !== userId) {
      bindings[record.key].userId = userId;
      save();
    }
  }

  // contadores de keys que ya no existen
  let dirty = false;
  for (const key of Object.keys(bindings)) {
    if (!alive.has(key)) {
      delete bindings[key];
      dirty = true;
    }
  }
  if (dirty) save();

  // vencidos: se les quita el rol y se les avisa por privado
  const users = new Set(Object.values(bindings).map((b) => b.userId));
  for (const userId of users) {
    const theirs = Object.values(bindings).filter((b) => b.userId === userId);
    const hasLive = theirs.some((b) => !b.expiresAt || b.expiresAt > now);
    if (hasLive) continue;
    // ya se le aviso y se le quito el rol: no se repite cada minuto
    if (theirs.every((b) => b.notified)) continue;

    const res = await removeIfExpired(client, userId, 'buyer: cuenta atrás terminada');
    const hasta = Math.max(...theirs.map((b) => b.expiresAt || 0));

    if (res.removed) {
      changed += 1;
      await dm(client, userId, `⌛ Tu tiempo de **buyer** ha terminado (${fmtDate(hasta)}). El rol se ha quitado del servidor.\nSi necesitas renovarlo, abre un ticket.`).catch((err) =>
        console.error('[keyroles] no pude avisar del vencimiento:', err.message)
      );
    }

    // si algun servidor fallo al quitar el rol se reintenta, pero ya sin mandar DM
    if (!res.pending) {
      for (const b of theirs) b.notified = true;
      save();
    }
  }

  return { owners: users.size, keys: keys.length, changed };
}

// tras borrar una key: quitar el rol si al usuario no le queda ninguna viva
async function release(client, userId) {
  for (const [key, b] of Object.entries(bindings)) {
    if (b.userId === userId) delete bindings[key];
  }
  save();
  return removeIfExpired(client, userId, 'buyer: key revocada');
}

function start(client) {
  const n = load();
  console.log(`[keyroles] copia local cargada: ${n} key(s) enlazada(s)`);
  const run = () => sync(client).catch((err) => console.error('[keyroles] sync:', err.message));
  setTimeout(run, 10 * 1000);
  setInterval(run, SYNC_EVERY);
  console.log('[keyroles] contador del rol buyer activo (revisa cada minuto)');
}

function find(key) {
  return bindings[key] || null;
}

// sumar/quitar horas al contador (lo usa /key addtime)
function extend(key, hours) {
  const b = bindings[key];
  if (!b || !b.expiresAt || !hours) return null;
  b.expiresAt += hours * 3600000;
  save();
  return b.expiresAt;
}

// resumen del contador para el embed de /key info
function describe(key) {
  const b = bindings[key];
  if (!b) return 'sin rol buyer (key no enlazada a nadie)';
  if (!b.expiresAt) return `<@${b.userId}> · sin límite (lifetime)`;
  const left = b.expiresAt - Date.now();
  if (left <= 0) return `<@${b.userId}> · cuenta atrás terminada (rol quitado)`;
  return `<@${b.userId}> · quedan **${fmtLeft(left)}** (hasta ${fmtDate(b.expiresAt)})`;
}

module.exports = {
  start,
  find,
  describe,
  extend,
  dmText,
  fmtDate,
  fmtLeft,
  sync,
  bind,
  release,
  ownerId,
  noteOwner,
  keepAccess,
  timeLeft,
  listAllKeys,
  BUYER_ROLE_ID,
  load,
  save,
  bindings: () => bindings,
};