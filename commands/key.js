const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  UserSelectMenuBuilder,
} = require('discord.js');
const pwf = require('../pwf');
const keyroles = require('../keyroles');
const keylog = require('../keylog');

const PRODUCT_CHANNEL_ID = '1571415999163404298';
const LOADER_CHANNEL_ID = '1571760497718722630';
const TUTORIAL_CHANNEL_ID = '1574177906421276914';

const STATUS = {
  unused: { label: '⚪ sin usar', short: 'UNUSED', color: 0x95a5a6 },
  active: { label: '🟢 activa', short: 'ACTIVE', color: 0x57f287 },
  expired: { label: '🔴 caducada', short: 'EXPIRED', color: 0xed4245 },
  paused: { label: '⏸️ en pausa', short: 'PAUSED', color: 0xfee75c },
  banned: { label: '⛔ baneada', short: 'BANNED', color: 0xed4245 },
  redeemed: { label: '✅ canjeada', short: 'REDEEMED', color: 0x5865f2 },
};

const UNITS = { d: 'days', h: 'hours', w: 'weeks', mo: 'months', m: 'months' };
const UNIT_LABEL = { days: 'días', hours: 'horas', weeks: 'semanas', months: 'meses' };

function st(status) {
  return STATUS[status] || { label: String(status || '?'), short: String(status || '?').toUpperCase(), color: 0x5865f2 };
}

// 30d / 12h / 2w / 3m / lifetime  ->  { type, duration }
function parseSpec(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (['lifetime', 'vida', 'permanente', 'inf'].includes(s)) return { type: 'lifetime' };
  const m = s.match(/^(\d+)\s*(d|h|w|mo|m)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!(n > 0)) return null;
  return { type: UNITS[m[2] || 'd'], duration: n };
}

function describeSpec(spec) {
  if (spec.type === 'lifetime') return 'de por vida';
  return `${spec.duration} ${UNIT_LABEL[spec.type] || spec.type}`;
}

// 7d / 12h / -3d  ->  { days } o { hours }
function parseTime(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/\s+/g, '');
  const m = s.match(/^(-?)(\d+)(d|h|w|mo|m)?$/);
  if (!m) return null;
  const n = Number(m[2]) * (m[1] === '-' ? -1 : 1);
  if (!n) return null;
  const u = m[3] || 'd';
  if (u === 'h') return { hours: n };
  if (u === 'd') return { days: n };
  if (u === 'w') return { days: n * 7 };
  return { days: n * 30 };
}

function timeLeft(k) {
  if (k.lifetime) return 'de por vida';
  if (k.status === 'unused') return 'empieza al primer uso';
  if (k.status === 'paused') return k.paused_days_left != null ? `${k.paused_days_left} días (pausada)` : 'en pausa';
  if (k.days_left != null && k.days_left >= 1) return `${k.days_left} días`;
  if (k.hours_left != null && k.hours_left >= 1) return `${k.hours_left} h`;
  if (k.status === 'active') return 'menos de 1 h';
  return '—';
}

function fecha(iso, ctx) {
  if (!iso) return '—';
  try {
    return ctx.fmtDate(new Date(iso));
  } catch {
    return String(iso);
  }
}

function keyEmbed(k, ctx) {
  const s = st(k.status);
  const e = new EmbedBuilder()
    .setTitle(`🔑 ${k.key}`)
    .setColor(s.color)
    .addFields(
      { name: 'Estado', value: s.label, inline: true },
      { name: 'Le queda', value: timeLeft(k), inline: true },
      { name: 'PCs', value: `${k.devices}/${k.max_devices}`, inline: true },
      { name: 'Creada', value: fecha(k.created_at, ctx), inline: true },
      { name: 'Caduca', value: k.lifetime ? 'nunca' : fecha(k.expires_at, ctx), inline: true },
      { name: 'Logins', value: String(k.total_logins ?? 0), inline: true }
    )
    .setFooter({ text: `support id ${k.support_id}` });
  if (k.note) e.addFields({ name: 'Nota', value: String(k.note).slice(0, 200) });
  if (k.customer_name) e.addFields({ name: 'Cliente', value: String(k.customer_name).slice(0, 200) });
  const who = keyroles.describe(k.key);
  if (who) e.addFields({ name: 'Buyer', value: who.slice(0, 1000) });
  return e;
}

module.exports = {
  name: 'key',
  type: 'slash',
  data: {
    name: 'key',
    description: 'crear y gestionar licencias del panel PWF Auth (solo staff)',
    options: [
      {
        type: 1,
        name: 'crear',
        description: 'crear keys nuevas (aparecen al momento en el panel)',
        options: [
          { type: 3, name: 'duracion', description: '30d, 12h, 2w, 3m (meses) o lifetime', required: true },
          { type: 4, name: 'cantidad', description: 'cuántas keys (1-50, por defecto 1)', required: false, min_value: 1, max_value: 50 },
          { type: 4, name: 'pcs', description: 'cuántos PCs por key (por defecto 1)', required: false, min_value: 1, max_value: 10 },
          { type: 3, name: 'nota', description: 'cliente o nota interna', required: false, max_length: 200 },
          { type: 6, name: 'usuario', description: 'usuario que recibe el rol buyer desde ya, por el tiempo de la key', required: false },
        ],
      },
      {
        type: 1,
        name: 'info',
        description: 'estado de una key (tiempo, PCs, logins)',
        options: [{ type: 3, name: 'clave', description: 'la key o su support id', required: true }],
      },
      {
        type: 1,
        name: 'lista',
        description: 'últimas keys del panel',
        options: [
          {
            type: 3,
            name: 'filtro',
            description: 'por defecto todas',
            required: false,
            choices: [
              { name: 'todas', value: 'all' },
              { name: 'activas', value: 'active' },
              { name: 'sin usar', value: 'unused' },
              { name: 'caducadas', value: 'expired' },
              { name: 'pausadas', value: 'paused' },
              { name: 'baneadas', value: 'banned' },
            ],
          },
        ],
      },
      {
        type: 1,
        name: 'addtime',
        description: 'sumar o quitar tiempo a una key',
        options: [
          { type: 3, name: 'clave', description: 'la key o su support id', required: true },
          { type: 3, name: 'tiempo', description: '7d, 12h, -3d para quitar', required: true },
        ],
      },
      {
        type: 1,
        name: 'reset',
        description: 'liberar los PCs de una key (cambio de ordenador)',
        options: [{ type: 3, name: 'clave', description: 'la key o su support id', required: true }],
      },
      {
        type: 1,
        name: 'asignar',
        description: 'elegir el usuario de discord que recibe el rol buyer con esta key',
        options: [{ type: 3, name: 'clave', description: 'la key o su support id', required: true }],
      },
      {
        type: 1,
        name: 'revocar',
        description: 'borrar una key del panel',
        options: [{ type: 3, name: 'clave', description: 'la key o su support id', required: true }],
      },
    ],
  },

  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const sub = interaction.options.getSubcommand(true);
    await interaction.deferReply({ ephemeral: true });

    try {
      // ---------- crear ----------
      if (sub === 'crear') {
        const spec = parseSpec(interaction.options.getString('duracion'));
        if (!spec) {
          return interaction.editReply({
            content: 'duración no válida. usa `30d`, `12h`, `2w`, `3m` (meses) o `lifetime`.',
          });
        }
        const count = interaction.options.getInteger('cantidad') || 1;
        const pcs = interaction.options.getInteger('pcs') || 1;
        const nota = interaction.options.getString('nota') || '';

        const out = await pwf.createKeys({
          count,
          type: spec.type,
          duration: spec.duration,
          maxDevices: pcs,
          note: nota,
        });
        const keys = (out.keys || []).map((k) => (typeof k === 'string' ? k : k.key));
        if (!keys.length) return interaction.editReply({ content: 'el panel no devolvió ninguna key.' });

        const embed = new EmbedBuilder()
          .setTitle(count === 1 ? '🔑 Key creada' : `🔑 ${count} keys creadas`)
          .setColor(0x57f287)
          .setDescription('```\n' + keys.join('\n') + '\n```')
          .addFields(
            { name: 'Duración', value: describeSpec(spec), inline: true },
            { name: 'PCs', value: String(pcs), inline: true },
            { name: 'Creada por', value: `${interaction.user}`, inline: true }
          )
          .setFooter({ text: 'usa el selector de abajo para darle el rol buyer · solo tú ves esto' });
        if (nota) embed.addFields({ name: 'Nota', value: nota });

        // con usuario: rol buyer INMEDIATO (sin canjear la key) y cuenta atrás
        // de los dias de la key. El vencimiento se guarda en el panel y en
        // disco, asi un reinicio no lo borra (ver keyroles.js)
        const user = interaction.options.getUser('usuario');
        const ends = [];
        const fallos = [];
        const avisos = [];
        let rolOk = null;
        let dmOk = null;
        if (user) {
          for (const k of keys) {
            try {
              const record = await pwf.getKey(k).then((r) => r.key);
              const res = await keyroles.bind(interaction.client, { ...record, note: nota || record.note }, user.id, { username: user.username });
              if (res.endMs) ends.push(res.endMs);
              rolOk = res.rol;
              dmOk = res.dmOk;
              if (!res.rol) avisos.push(`rol buyer: ${(res.problemas[0] || 'no se pudo añadir').slice(0, 120)}`);
              if (!res.dmOk) avisos.push(`dm: ${res.dmError.slice(0, 120)}`);
            } catch (err) {
              fallos.push(err.message);
              avisos.push(`error: ${err.message.slice(0, 120)}`);
            }
          }
          embed.addFields({ name: 'Buyer', value: `${user} · rol dado ya`, inline: true });
          fallos.push(...avisos);
          if (spec.type === 'lifetime') {
            embed.addFields({ name: 'Cuenta atrás', value: 'sin límite (lifetime)' });
          } else if (ends.length) {
            const last = Math.max(...ends);
            embed.addFields({
              name: 'Cuenta atrás',
              value: `termina el ${keyroles.fmtDate(last)} (<t:${Math.floor(last / 1000)}:R>)`,
            });
          }
          embed.setFooter({ text: 'cuando acabe la cuenta atrás pierde el rol aunque la key siga sin usar · solo tú ves esto' });
          if (fallos.length) {
            embed.addFields({ name: '⚠️ Aviso', value: fallos.slice(0, 4).join('\n').slice(0, 1000) });
          }

          embed.setFooter({ text: 'asigna el usuario con el selector de abajo · solo tú ves esto' });
        }

        // log en el canal de keys (webhook): quien la creo, roles, key, tiempo, PCs...
        let buyerMember = null;
        if (user) buyerMember = await interaction.guild.members.fetch(user.id).catch(() => null);
        keylog
          .keyCreated({
            guild: interaction.guild,
            staff: interaction.user,
            staffMember: interaction.member,
            buyer: user,
            buyerMember,
            keys,
            duracion: describeSpec(spec),
            pcs,
            nota,
            rolOk: rolOk === null ? undefined : rolOk,
            dmOk: dmOk === null ? undefined : dmOk,
            avisos,
          })
          .catch((err) => console.error('[keylog] crear:', err.message));

      // selector de usuario: se puede asignar el buyer ahora, sin rehacer la key
      const picker = new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder()
          .setCustomId('keyuser:' + interaction.id)
          .setPlaceholder('Elige el usuario (discord) para darle el rol buyer')
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.editReply({ embeds: [embed], components: [picker] });
    }

    // ---------- asignar buyer a una key ya creada ----------
    if (sub === 'asignar') {
      const found = await pwf.getKey(interaction.options.getString('clave'));
      const record = found.key;
      const row = new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder()
          .setCustomId('keyuse:' + record.key)
          .setPlaceholder(`A quién le doy ${record.key} (rol buyer)`)
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.editReply({ embeds: [keyEmbed(record, ctx)], components: [row] });
    }

    // ---------- asignar buyer a una key ya creada ----------
    if (sub === 'asignar') {
      const found = await pwf.getKey(interaction.options.getString('clave'));
      const record = found.key;
      const pick = new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder()
          .setCustomId('keyuse:' + record.key)
          .setPlaceholder('A quién le doy esta key (rol buyer)')
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.editReply({ embeds: [keyEmbed(record, ctx)], components: [pick] });
    }

    // ---------- info ----------
      if (sub === 'info') {
        const out = await pwf.getKey(interaction.options.getString('clave'));
        const buyer = keyroles.describe(out.key.key);
        return interaction.editReply({ content: `👤 ${buyer}`, embeds: [keyEmbed(out.key, ctx)] });
      }

      // ---------- lista ----------
      if (sub === 'lista') {
        const filtro = interaction.options.getString('filtro') || 'all';
        const out = await pwf.listKeys({ status: filtro === 'all' ? undefined : filtro, limit: 20 });
        const list = out.keys || [];
        if (!list.length) return interaction.editReply({ content: 'no hay keys con ese filtro.' });

        const rows = list.slice(0, 15).map((k) => {
          const status = st(k.status).short.padEnd(8);
          const left = (k.lifetime ? 'lifetime' : timeLeft(k)).slice(0, 18).padEnd(18);
          return `${k.key.padEnd(20)} ${status} ${left} ${k.devices}/${k.max_devices}`;
        });

        const embed = new EmbedBuilder()
          .setTitle('🔑 Keys del panel')
          .setColor(0x5865f2)
          .setDescription('```\n' + rows.join('\n') + '\n```')
          .setFooter({
            text: `${out.total ?? list.length} en total · mostrando ${rows.length} · /key info <clave> para el detalle`,
          });
        return interaction.editReply({ embeds: [embed] });
      }

      // ---------- addtime ----------
      if (sub === 'addtime') {
        const t = parseTime(interaction.options.getString('tiempo'));
        if (!t) return interaction.editReply({ content: 'tiempo no válido. usa `7d`, `12h`, `-3d` para quitar.' });
        const found = await pwf.getKey(interaction.options.getString('clave'));
        const key = found.key.key;
        await pwf.addTime(key, t);
        // si la key estaba enlazada, la cuenta atrás del rol buyer se mueve igual
        const endMs = keyroles.extend(key, t);
        const after = await pwf.getKey(key);
        const cola = endMs ? ` · buyer hasta ${keyroles.fmtDate(endMs)}` : '';
        return interaction.editReply({ content: `✅ tiempo actualizado en \`${key}\`${cola}`, embeds: [keyEmbed(after.key, ctx)] });
      }

      // ---------- reset ----------
      if (sub === 'reset') {
        const found = await pwf.getKey(interaction.options.getString('clave'));
        const key = found.key.key;
        await pwf.resetHwid(key);
        const after = await pwf.getKey(key);
        return interaction.editReply({
          content: `✅ PCs liberados de \`${key}\` (el cliente puede volver a entrar en otro PC)`,
          embeds: [keyEmbed(after.key, ctx)],
        });
      }

      // ---------- revocar ----------
      if (sub === 'revocar') {
        const found = await pwf.getKey(interaction.options.getString('clave'));
        const key = found.key.key;
        const owner = keyroles.ownerId(found.key) || keyroles.noteOwner(found.key);
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('yes').setLabel('Sí, borrar').setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId('no').setLabel('Cancelar').setStyle(ButtonStyle.Secondary)
        );
        await interaction.editReply({ content: `¿borrar \`${key}\`? no se puede deshacer.`, components: [row] });

        const conf = await interaction
          .awaitMessageComponent({ componentType: ComponentType.Button, time: 30000 })
          .catch(() => null);
        if (!conf) {
          return interaction.editReply({ content: 'cancelado (sin respuesta).', components: [] }).catch(() => {});
        }
        await conf.deferUpdate();
        if (conf.customId !== 'yes') {
          return interaction.editReply({ content: 'cancelado.', components: [] }).catch(() => {});
        }
        const out = await pwf.deleteKey(key);
        let extra = '';
        if (owner) {
          const res = await keyroles.release(interaction.client, owner).catch(() => null);
          if (res && res.removed) extra = ` y se le quitó el rol buyer a <@${owner}>`;
        }
        return interaction.editReply({ content: `🗑️ key eliminada: \`${out.deleted || key}\`${extra}`, embeds: [], components: [] });
      }

      return interaction.editReply({ content: 'subcomando desconocido.' });
    } catch (err) {
      console.error('key command error:', err.message);
      return interaction.editReply({ content: `⚠️ ${err.message}` }).catch(() => {});
    }
  },
};