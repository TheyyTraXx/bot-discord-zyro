// Cliente de la API del panel PWF Auth (https://pwfauth.com/docs/developer-api).
// Las keys se crean en el panel, no en local, asi que aparecen alli al momento.
// App: "Theyware" -> las keys salen con el formato THEYWARE-XXXX-XXXX.

const BASE = 'https://pwfauth.com/api/v1';
// TODO: mover a la variable de entorno PWF_API_KEY y borrar el valor de aqui.
const API_KEY = process.env.PWF_API_KEY || 'pwf_73be3103427ab657adcd8c141ad091b3b4a191f8e179c2e8';
const TIMEOUT_MS = 12000;

async function call(method, path, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    throw new Error(
      err.name === 'AbortError'
        ? 'el panel no respondio a tiempo'
        : `no se pudo conectar con el panel (${err.message})`
    );
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!data) throw new Error(`respuesta invalida del panel (HTTP ${res.status})`);
  if (!res.ok || data.success === false) {
    const e = new Error(data.message || `error del panel (HTTP ${res.status})`);
    e.code = data.error || `HTTP_${res.status}`;
    throw e;
  }
  return data;
}

function query(params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

module.exports = {
  getMe: () => call('GET', '/me'),

  createKeys: ({ count = 1, type = 'days', duration, maxDevices = 1, note = '' } = {}) =>
    call('POST', '/keys', {
      count,
      type,
      ...(type === 'lifetime' ? {} : { duration }),
      max_devices: maxDevices,
      note,
    }),

  getKey: (key) => call('GET', `/keys/${encodeURIComponent(key)}`),

  updateKey: (key, fields) => call('PATCH', `/keys/${encodeURIComponent(key)}`, fields),

  listKeys: ({ status, q, limit = 20, offset = 0 } = {}) =>
    call('GET', `/keys${query({ status, q, limit, offset })}`),

  addTime: (key, { days, hours }) =>
    call('POST', `/keys/${encodeURIComponent(key)}/add-time`, days !== undefined ? { days } : { hours }),

  resetHwid: (key) => call('POST', `/keys/${encodeURIComponent(key)}/reset-hwid`, {}),

  deleteKey: (key) => call('DELETE', `/keys/${encodeURIComponent(key)}`),
};