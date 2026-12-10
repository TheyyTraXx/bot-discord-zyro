// Sistema de niveles por actividad.
//
// Reglas del proyecto:
//   - 1 mensaje valido = 1 XP
//   - Nivel N requiere N*100 XP acumulados  -> nivel 10 = 1000 mensajes
//   - maximo 2 mensajes que dan XP por minuto y usuario (anti-spam)
//   - al llegar a nivel 10 -> 2 semanas de key (lo gestiona el staff con /levelreward)
//
// Persistencia en JSON para que sobreviva a los reinicios de Render.

const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '.data');
const DATA_FILE = path.join(DATA_DIR, 'levels.json');

const XP_PER_MESSAGE = 1;
const XP_PER_LEVEL = 100; // nivel * 100
const MAX_LEVEL = 100;
const REWARD_LEVEL = 10; // nivel que da la key de 2 semanas

const RATE_LIMIT = 2; // mensajes con XP
const RATE_WINDOW_MS = 60 * 1000; // por minuto

// minimo de caracteres para que el mensaje cuente (evita "a", "b", "c")
const MIN_LENGTH = 5;

/** @type {Map<string, User>} userId -> { xp, level, messages, lastXpAt: number[], rewardClaimed: boolean, rewardedAt: number|null } */
const users = new Map();

function ensureDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (err) {
    console.error('levels: no se pudo crear el directorio:', err.message);
  }
}

function load() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    for (const [id, u] of Object.entries(raw)) users.set(id, u);
    console.log(`levels: cargados ${users.size} usuario(s)`);
  } catch (err) {
    console.error('levels: error al cargar:', err.message);
  }
}

function saveNow() {
  try {
    ensureDir();
    const obj = {};
    for (const [id, u] of users) obj[id] = u;
    fs.writeFileSync(DATA_FILE, JSON.stringify(obj, null, 2));
  } catch (err) {
    console.error('levels: error al guardar:', err.message);
  }
}

function save() {
  // guardado inmediato: en Render el disco es efimero y los reinicios son
  // frecuentes, perder el debounce significa perder XP real de los usuarios.
  saveNow();
}

function getUser(userId) {
  let u = users.get(userId);
  if (!u) {
    u = { xp: 0, level: 0, messages: 0, lastXpAt: [], rewardClaimed: false, rewardedAt: null };
    users.set(userId, u);
  }
  // compatibilidad con datos viejos
  if (!Array.isArray(u.lastXpAt)) u.lastXpAt = [];
  if (u.messages === undefined) u.messages = 0;
  if (u.rewardClaimed === undefined) u.rewardClaimed = false;
  return u;
}

/** XP necesaria para alcanzar un nivel (acumulada). Nivel N = N*100 */
function xpForLevel(level) {
  return level * XP_PER_LEVEL;
}

function levelFromXp(xp) {
  const lvl = Math.floor(xp / XP_PER_LEVEL);
  return Math.min(lvl, MAX_LEVEL);
}

/** Mensajes que faltan para el siguiente nivel */
function progress(user) {
  const current = user.level;
  const next = Math.min(current + 1, MAX_LEVEL);
  const base = xpForLevel(current);
  const target = xpForLevel(next);
  const into = user.xp - base;
  const need = Math.max(1, target - base);
  return {
    current,
    next,
    into: Math.max(0, into),
    need,
    percent: Math.min(100, Math.round((Math.max(0, into) / need) * 100)),
    remaining: Math.max(0, target - user.xp),
    maxed: current >= MAX_LEVEL,
  };
}

function isRateLimited(user, now) {
  user.lastXpAt = user.lastXpAt.filter((t) => now - t < RATE_WINDOW_MS);
  return user.lastXpAt.length >= RATE_LIMIT;
}

/**
 * Procesa un mensaje. Devuelve null si no da XP, o
 * { gained, levelUp, from, to, user } si si.
 */
function addMessage(userId, content, now = Date.now()) {
  const text = String(content || '').trim();

  // no cuenta: muy corto, solo emojis/enlaces, o solo menciones
  if (text.length < MIN_LENGTH) return null;
  if (/^<@!?&?\d+>$/.test(text)) return null;
  if (/^(https?:\/\/\S+)$/i.test(text)) return null;

  const user = getUser(userId);

  if (isRateLimited(user, now)) return null;

  user.lastXpAt.push(now);
  user.xp += XP_PER_MESSAGE;
  user.messages += 1;

  const before = user.level;
  const after = levelFromXp(user.xp);
  user.level = after;
  save();

  return {
    gained: XP_PER_MESSAGE,
    levelUp: after > before,
    from: before,
    to: after,
    user,
    totalMessages: user.messages,
  };
}

/** Marca la recompensa del nivel 10 como entregada */
function claimReward(userId) {
  const u = getUser(userId);
  if (u.rewardClaimed) return false;
  u.rewardClaimed = true;
  u.rewardedAt = Date.now();
  save();
  return true;
}

function reset(userId) {
  users.delete(userId);
  save();
}

function leaderboard(limit = 10) {
  return [...users.entries()]
    .map(([id, u]) => ({ id, ...u }))
    .sort((a, b) => b.xp - a.xp)
    .slice(0, limit);
}

function bar(percent, size = 10) {
  const filled = Math.round((percent / 100) * size);
  return '█'.repeat(Math.max(0, filled)) + '░'.repeat(Math.max(0, size - filled));
}

function init() {
  load();
}

module.exports = {
  init,
  addMessage,
  getUser,
  progress,
  bar,
  claimReward,
  reset,
  leaderboard,
  xpForLevel,
  levelFromXp,
  XP_PER_LEVEL,
  XP_PER_MESSAGE,
  REWARD_LEVEL,
  MAX_LEVEL,
  RATE_LIMIT,
  RATE_WINDOW_MS,
  MIN_LENGTH,
  users,
};
