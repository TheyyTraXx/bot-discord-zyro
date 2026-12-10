// Roles temporales (/roltemp).
// Da un rol a un usuario y lo retira automaticamente al vencer.
// Persistencia en JSON para sobrevivir a los reinicios de Render.

const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '.data');
const DATA_FILE = path.join(DATA_DIR, 'roletemps.json');

/** @type {Map<string, TempRole>} key = `${guildId}:${userId}:${roleId}` */
const temps = new Map();
let saveTimer = null;

function ensureDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (err) {
    console.error('roletemp: no se pudo crear el directorio:', err.message);
  }
}

function load() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    for (const t of raw) temps.set(t.key, t);
    console.log(`roletemp: cargados ${temps.size} rol(es) temporal(es)`);
  } catch (err) {
    console.error('roletemp: error al cargar:', err.message);
  }
}

function saveNow() {
  try {
    ensureDir();
    fs.writeFileSync(DATA_FILE, JSON.stringify([...temps.values()], null, 2));
  } catch (err) {
    console.error('roletemp: error al guardar:', err.message);
  }
}

function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, 800);
}

/** formatos: 30s, 10m, 2h, 1d, 1h30m; si solo numero -> minutos */
function parseDuration(input) {
  if (!input) return null;
  const s = String(input).trim().toLowerCase();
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

function keyOf(guildId, userId, roleId) {
  return `${guildId}:${userId}:${roleId}`;
}

/**
 * Crea o reemplaza un rol temporal.
 * @returns {object} el registro guardado
 */
function add({ guildId, userId, roleId, expiresAt, addedBy }) {
  const key = keyOf(guildId, userId, roleId);
  const rec = {
    key,
    guildId,
    userId,
    roleId,
    addedBy,
    addedAt: Date.now(),
    expiresAt,
  };
  temps.set(key, rec);
  saveNow();
  return rec;
}

function remove(guildId, userId, roleId) {
  const key = keyOf(guildId, userId, roleId);
  const had = temps.delete(key);
  if (had) saveNow();
  return had;
}

function listFor(guildId, userId) {
  return [...temps.values()].filter(
    (t) => t.guildId === guildId && (!userId || t.userId === userId)
  );
}

function fmtUnix(ms) {
  return `<t:${Math.floor(ms / 1000)}:F>`;
}

function fmtRelative(ms) {
  return `<t:${Math.floor(ms / 1000)}:R>`;
}

/** Devuelve un texto legible de la duracion */
function humanize(ms) {
  const parts = [];
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s && !d && !h) parts.push(`${s}s`);
  return parts.join(' ') || '0s';
}

// ---------- loop de expiracion ----------
let loopStarted = false;
async function expireRoles(client, logFn) {
  const now = Date.now();
  for (const t of [...temps.values()]) {
    if (now < t.expiresAt) continue;

    try {
      const guild = await client.guilds.fetch(t.guildId).catch(() => null);
      if (!guild) {
        temps.delete(t.key);
        saveNow();
        continue;
      }
      const member = await guild.members.fetch(t.userId).catch(() => null);
      if (!member) {
        temps.delete(t.key);
        saveNow();
        continue;
      }

      if (member.roles.cache.has(t.roleId)) {
        await member.roles.remove(t.roleId, 'rol temporal expirado');
      }
      temps.delete(t.key);
      saveNow();

      if (logFn) {
        await logFn(
          client,
          `⏳ **Rol temporal expirado**\n` +
            `Usuario: ${member.user.tag} (${member.id})\n` +
            `Rol: <@&${t.roleId}>\n` +
            `Dado: ${new Date(t.addedAt).toLocaleString('es-ES')}\n` +
            `Duraba hasta: ${new Date(t.expiresAt).toLocaleString('es-ES')}`
        ).catch(() => {});
      }
    } catch (err) {
      console.error('roletemp expire error:', err.message);
      // si falla por permisos, lo dejamos para el siguiente intento
    }
  }
}

function startLoop(client, logFn) {
  if (loopStarted) return;
  loopStarted = true;
  load();

  setInterval(() => {
    expireRoles(client, logFn).catch((err) =>
      console.error('roletemp loop error:', err.message)
    );
  }, 30000);

  console.log('roletemp listo');
}

module.exports = {
  startLoop,
  expireRoles,
  add,
  remove,
  listFor,
  parseDuration,
  humanize,
  fmtUnix,
  fmtRelative,
  temps,
};
