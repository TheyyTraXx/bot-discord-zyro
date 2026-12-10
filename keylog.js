// ---------- log de keys en un canal privado via webhook ----------
// Cada /key crear (y cada asignacion desde el selector) manda aqui un mensaje
// ordenado y a todo el ancho con TODO: quien la creo, cuando, para quien, los
// roles de cada uno, la key, el tiempo, los PCs y si el rol/DM salieron bien.
const { EmbedBuilder } = require('discord.js');

const WEBHOOK_URL =
  process.env.KEY_LOG_WEBHOOK ||
  'https://discord.com/api/webhooks/1577727619707838658/TAsuO-60YlxGrkYA86s6kLtkJHG6fyT8Q8bmHEl-ZYD7XLYnOpFkyeJCX6nXbWvZF-ke';

const ROLE_COLORS = {
  ok: 0x57f287,
  aviso: 0xfee75c,
  error: 0xed4245,
};

// los roles del miembro, del mas alto al mas bajo (sin @everyone)
function rolesOf(member) {
  if (!member || !member.roles || !member.roles.cache) return 'desconocido';
  const roles = [...member.roles.cache.values()]
    .filter((r) => r && r.name && r.id !== (member.guild && member.guild.id))
    .sort((a, b) => (b.position || 0) - (a.position || 0));
  if (!roles.length) return 'ninguno';
  return roles.slice(0, 20).map((r) => `\`${r.name}\``).join(' ');
}

function userLine(user, member) {
  if (!user) return 'desconocido';
  return [`**${user.tag || user.username}**`, `<@${user.id}>`, `\`${user.id}\``].join('\n');
}

function fecha(ms) {
  const seg = Math.floor(ms / 1000);
  return `<t:${seg}:F>  ·  <t:${seg}:R>`;
}

async function send(payload) {
  try {
    // wait=true: Discord responde con el mensaje creado (asi se ven los errores)
    const url = WEBHOOK_URL + (WEBHOOK_URL.includes('?') ? '&' : '?') + 'wait=true';
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) console.error(`[keylog] webhook ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.ok;
  } catch (err) {
    console.error('[keylog] no pude enviar el log:', err.message);
    return false;
  }
}

// una key recien creada (+ quien la creo y para quien)
async function keyCreated({ guild, staff, staffMember, buyer, buyerMember, keys, duracion, pcs, nota, rolOk, dmOk, avisos }) {
  const ahora = Date.now();
  const keyText = keys.length === 1 ? keys[0] : `${keys.length} keys`;
  const color = avisos && avisos.length ? ROLE_COLORS.aviso : ROLE_COLORS.ok;

  const embed = new EmbedBuilder()
    .setTitle(`🔑 Key creada · ${keyText}`)
    .setColor(color)
    .addFields(
      { name: '📅 Fecha y hora', value: fecha(ahora) },
      { name: '🔑 Key(s)', value: '```\n' + keys.join('\n') + '\n```' },
      { name: '⏳ Tiempo', value: duracion || 'no indicado' },
      { name: '💻 Dispositivos (PCs)', value: `${pcs || 1} permitido(s) · 0 en uso` }
    );

  embed.addFields({
    name: '🙋 Creada por',
    value: [userLine(staff, staffMember), '', `**Roles:** ${rolesOf(staffMember)}`].join('\n'),
  });

  embed.addFields({
    name: '👤 Comprador / buyer',
    value: buyer
      ? [userLine(buyer, buyerMember), '', `**Roles:** ${rolesOf(buyerMember)}`].join('\n')
      : 'sin asignar todavía',
  });

  if (nota) embed.addFields({ name: '📝 Nota', value: String(nota).slice(0, 1000) });

  if (buyer) {
    const estado = [];
    estado.push(`**Rol buyer:** ${rolOk ? '✅ puesto' : '❌ no se pudo poner'}`);
    estado.push(`**DM de bienvenida:** ${dmOk ? '✅ enviado' : '❌ falló'}`);
    if (avisos && avisos.length) estado.push('```\n' + avisos.slice(0, 5).join('\n').slice(0, 900) + '\n```');
    embed.addFields({ name: '📦 Estado del buyer', value: estado.join('\n') });
  }

  embed
    .setFooter({ text: `${guild ? guild.name : 'Discord'} · log de keys` })
    .setTimestamp();

  return send({ username: 'TheyWare · Keys', embeds: [embed] });
}

// el staff eligio a posteriori a quien le da la key (selector del mensaje)
async function keyAssigned({ guild, staff, staffMember, buyer, buyerMember, keys, hasta, rolOk, dmOk, avisos }) {
  const embed = new EmbedBuilder()
    .setTitle(`👤 Key asignada · ${keys.join(' + ')}`)
    .setColor(avisos && avisos.length ? ROLE_COLORS.aviso : ROLE_COLORS.ok)
    .addFields(
      { name: '📅 Fecha y hora', value: fecha(Date.now()) },
      { name: '🔑 Key(s)', value: '```\n' + keys.join('\n') + '\n```' },
      { name: '⏳ Buyer hasta', value: hasta || 'sin límite' },
      { name: '🙋 Asignada por', value: [userLine(staff, staffMember), '', `**Roles:** ${rolesOf(staffMember)}`].join('\n') },
      { name: '👤 Cliente', value: [userLine(buyer, buyerMember), '', `**Roles:** ${rolesOf(buyerMember)}`].join('\n') }
    );
  const estado = [`**Rol buyer:** ${rolOk ? '✅ puesto' : '❌ no se pudo poner'}`, `**DM:** ${dmOk ? '✅ enviado' : '❌ falló'}`];
  if (avisos && avisos.length) estado.push('```\n' + avisos.slice(0, 5).join('\n').slice(0, 900) + '\n```');
  embed.addFields({ name: '📦 Estado', value: estado.join('\n') });
  embed.setFooter({ text: `${guild ? guild.name : 'Discord'} · log de keys` }).setTimestamp();
  return send({ username: 'TheyWare · Keys', embeds: [embed] });
}

module.exports = { keyCreated, keyAssigned, rolesOf, WEBHOOK_URL };