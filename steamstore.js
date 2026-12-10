// Estado del stock de /steam guardado en un mensaje del canal de logs.
//
// Render (plan free) no tiene disco: el archivo local se borra en cada reinicio,
// asi que la fuente de verdad es un mensaje del propio bot que se edita cada vez
// que alguien coge una cuenta. Asi el stock sobrevive a reinicios y redeploys sin
// depender de archivos ni de bases de datos.
//
// Formato guardado (compacto, cabe de sobra en 2000 caracteres):
//   {"v":1,"t":["login1","login2"],"c":{"userId":timestamp}}
//   t = logins ya entregados, c = enfriamiento de cada usuario

const fs = require('fs');
const path = require('path');

const MARK = 'STEAM-STOCK-V1';
const CHANNEL_ID = process.env.STEAM_STATE_CHANNEL || '1517588518249955479'; // canal de logs del staff
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '.data');
const FILE = path.join(DATA_DIR, 'steam.json');
const COOLDOWN_MS = 10 * 60 * 1000;

let cache = null; // { t: Set, c: object }

function empty() {
  return { t: new Set(), c: {} };
}

function normalize(raw) {
  const out = empty();
  if (!raw || typeof raw !== 'object') return out;
  if (Array.isArray(raw.t)) raw.t.forEach((x) => { if (typeof x === 'string') out.t.add(x); });
  if (raw.c && typeof raw.c === 'object') {
    const now = Date.now();
    for (const [k, v] of Object.entries(raw.c)) {
      if (Number(v) + COOLDOWN_MS > now) out.c[k] = Number(v);
    }
  }
  return out;
}

function pack(state) {
  return JSON.stringify({ v: 1, t: [...state.t], c: state.c });
}

// copia local por si Discord falla (no es la fuente de verdad)
function writeLocal(state) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE + '.tmp', pack(state));
    fs.renameSync(FILE + '.tmp', FILE);
  } catch {}
}

function readLocal() {
  try {
    return normalize(JSON.parse(fs.readFileSync(FILE, 'utf8')));
  } catch {
    return null;
  }
}

function parseContent(content) {
  const i = String(content || '').indexOf(MARK);
  if (i === -1) return null;
  const rest = String(content).slice(i + MARK.length);
  const start = rest.indexOf('{');
  if (start === -1) return null;
  try {
    return JSON.parse(rest.slice(start));
  } catch {
    return null;
  }
}

async function findMessage(client) {
  const ch = await client.channels.fetch(CHANNEL_ID).catch(() => null);
  if (!ch) throw new Error(`no encuentro el canal de estado (${CHANNEL_ID})`);
  const msgs = await ch.messages.fetch({ limit: 50 }).catch(() => null);
  if (!msgs) throw new Error('no pude leer el canal de estado');
  const mine = msgs.find((m) => m.author.id === client.user.id && String(m.content || '').includes(MARK));
  return { ch, msg: mine || null };
}

async function load(client) {
  if (cache) return cache;
  let state = null;
  let leido = false;
  try {
    const { msg } = await findMessage(client);
    leido = true;
    const parsed = msg ? parseContent(msg.content) : null;
    if (parsed) state = normalize(parsed);
  } catch (err) {
    console.error('[steamstore] no pude leer el estado de Discord:', err.message);
  }
  // si no se pudo leer el mensaje del canal no nos fiamos del archivo local:
  // podria estar vacio y volveria a entregar cuentas ya dadas
  if (!leido) throw new Error('no pude leer el estado del stock en Discord');
  if (!state) state = readLocal() || empty();
  cache = state;
  return state;
}

async function save(client, state) {
  cache = state;
  writeLocal(state);
  const body = `**${MARK}**\n\`\`\`json\n${pack(state)}\n\`\`\``;
  const { ch, msg } = await findMessage(client);
  if (msg) {
    await msg.edit({ content: body });
  } else {
    const sent = await ch.send({ content: body });
    try { await sent.pin(); } catch {}
  }
  return true;
}

module.exports = { load, save, COOLDOWN_MS, MARK, _parse: parseContent, _reset: () => { cache = null; } };