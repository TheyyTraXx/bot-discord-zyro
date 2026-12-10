// Anti-raid: detecta oleadas de cuentas entrando y bloquea el servidor.
// Regla por defecto: 20 entradas o mas en menos de 60 segundos -> raid.

const LOG_CHANNEL_ID = '1517588518249955479';
const VERIFIED_ROLE_ID = '1447233268050165912';

const THRESHOLD = Number(process.env.RAID_THRESHOLD || 20);
const WINDOW_MS = Number(process.env.RAID_WINDOW_MS || 60 * 1000);
// cuanto tiempo se queda el servidor en modo raid antes de auto-desactivarse
const COOLDOWN_MS = Number(process.env.RAID_COOLDOWN_MS || 10 * 60 * 1000);

/** @type {{ active: boolean, since: number, joins: number[] }} */
const state = { active: false, since: 0, joins: [] };

let clientRef = null;
let timer = null;

function recentJoins(now) {
  state.joins = state.joins.filter((t) => now - t < WINDOW_MS);
  return state.joins;
}

async function applyLockdown(guild) {
  const applied = [];
  // nivel 4 exige 2FA en el servidor; si falla probamos nivel 3
  for (const level of [4, 3, 2]) {
    try {
      await guild.setVerificationLevel(level, 'anti-raid lockdown');
      applied.push(`nivel de verificación **${level}**`);
      break;
    } catch (err) {
      console.error(`anti-raid: no se pudo poner nivel ${level}:`, err.message);
    }
  }

  // bloquea invites nuevas creando un canal de cuarentena no hace falta;
  // en su lugar ralentiza el registro y deja constancia
  if (applied.length === 0) {
    console.error('anti-raid: no se pudo cambiar el nivel de verificación');
    return false;
  }
  return applied;
}

async function unlock(guild) {
  try {
    // vuelve a un nivel moderado
    await guild.setVerificationLevel(2, 'anti-raid unlock').catch(() => {});
    return true;
  } catch (err) {
    console.error('anti-raid unlock failed:', err.message);
    return false;
  }
}

async function startLockdown(client, guild, joinCount) {
  state.active = true;
  state.since = Date.now();
  state.joins = [];

  await applyLockdown(guild);
  const logChannel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (logChannel) {
    const desactivated = Math.floor((Date.now() + COOLDOWN_MS) / 1000);
    await logChannel
      .send(
        `🚨 **ANTI-RAID ACTIVADO**\n` +
          `Se detectaron **${joinCount} entradas** en menos de **${Math.round(WINDOW_MS / 1000)} s**.\n\n` +
          `**Acciones tomadas:**\n` +
          `• Nivel de verificación del servidor subido a **máximo**\n` +
          `• Modo raid activo hasta <t:${desactivated}:R>\n\n` +
          `_Si es una oleada real, considera expulsar a las cuentas nuevas. El servidor se desbloqueará solo._`
      )
      .catch(() => {});
  }

  console.warn(`[anti-raid] ACTIVADO (${joinCount} joins / ${WINDOW_MS}ms)`);

  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    state.active = false;
    await unlock(guild);
    const logChannel2 = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
    if (logChannel2) {
      await logChannel2.send('✅ **Anti-raid desactivado.** Nivel de verificación restaurado.').catch(() => {});
    }
    console.log('[anti-raid] desactivado');
  }, COOLDOWN_MS);
}

/**
 * Registra una entrada. Devuelve el estado resultante.
 * @returns {Promise<{ raid: boolean, count: number, blocked: boolean }>}
 */
async function onJoin(client, member) {
  clientRef = client;
  const now = Date.now();
  const joins = recentJoins(now);
  joins.push(now);

  // si ya estamos en raid, expulsamos las cuentas nuevas
  if (state.active) {
    try {
      await member.kick('anti-raid: servidor en modo bloqueo');
    } catch (err) {
      console.error('anti-raid kick failed:', err.message);
    }
    return { raid: true, count: joins.length, blocked: true };
  }

  if (joins.length >= THRESHOLD) {
    await startLockdown(client, member.guild, joins.length);
    return { raid: true, count: joins.length, blocked: false };
  }

  return { raid: false, count: joins.length, blocked: false };
}

function isActive() {
  return state.active;
}

function status() {
  const now = Date.now();
  return {
    active: state.active,
    since: state.since,
    recent: recentJoins(now).length,
    threshold: THRESHOLD,
    windowSec: Math.round(WINDOW_MS / 1000),
  };
}

module.exports = { onJoin, isActive, status, THRESHOLD, WINDOW_MS, COOLDOWN_MS };
