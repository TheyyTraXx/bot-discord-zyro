const { EmbedBuilder } = require('discord.js');

// /steam: da una cuenta de Steam del stock, la quita al momento y la manda al MD.
// Que cuentas ya se dieron y los enfriamientos se guardan en un mensaje del canal
// de staff (ver steamstore.js), asi que sobreviven a reinicios y redeploys.

const WEBMAIL = 'http://tb.dcmya.cn/';

// login, contraseña, correo, contraseña del correo
const SEED = [
  ["qfycc988746", "HxCwD863130", "qkgfav@77hfmq.ru", "31638397"],
  ["mbppb146954", "LbMqD016075", "oegdmr@77hfmq.ru", "13612843"],
  ["bprlr027789", "HhLqA438962", "ucbemw@77hfmq.ru", "71932526"],
  ["neehw628612", "VcOlV597471", "bbiply@77hfmq.ru", "69842677"],
  ["wcfkk922893", "LwMmI144010", "rbkswd@77hfmq.ru", "49184364"],
  ["yhbtn000324", "IrXtU799347", "uswksp@uwvm7m.ru", "79599761"],
  ["pokbz666564", "WoWdH793302", "eujtdx@77hfmq.ru", "92912617"],
  ["bgrcl739739", "VoPpA684832", "ltcsxa@77hfmq.ru", "91275967"],
  ["qxsqb142914", "HeBcT335713", "mctyqk@77hfmq.ru", "81157975"],
  ["lqxvz331635", "SmFcW896432", "rebhzb@77hfmq.ru", "43957123"],
  ["bxovg380591", "MuYjP796766", "fbrlfl@77hfmq.ru", "19814372"],
  ["ftdce181484", "KlKiK022832", "xfkfwe@77hfmq.ru", "24134411"],
  ["iqufs090991", "GhGlI373619", "qwfggd@77hfmq.ru", "35446367"],
  ["sjwko992753", "BoVyN421193", "zrooli@9u5go8.ru", "48533867"],
  ["gciqo148934", "JuErF006797", "ogrwsj@9u5go8.ru", "15831836"],
  ["aenuk260466", "IzWdY293771", "jprkko@77hfmq.ru", "56891612"],
  ["puezy527715", "PcNkS275115", "eharzp@77hfmq.ru", "96977592"],
  ["zhhtt946544", "UaPpC203549", "ejxlry@77hfmq.ru", "98698676"],
  ["fhuov695065", "JsOgC664000", "hhmpjg@77hfmq.ru", "36359621"],
  ["kcudq032281", "VtQuU446857", "hbkasw@9u5go8.ru", "39188563"],
  ["ogvsa980188", "JcIhX964406", "filkjw@77hfmq.ru", "17488586"],
  ["wmxpd666461", "ExFaP483396", "ugvwro@77hfmq.ru", "75337621"],
  ["znnxm201322", "IeOwF737036", "jdvptl@9u5go8.ru", "52451582"],
  ["yosbl549506", "HyLcQ558189", "xxazvy@77hfmq.ru", "25973755"],
  ["ubhxt743271", "OfYoR897309", "vultxy@9u5go8.ru", "82215617"],
  ["jodut449288", "KnHgR278088", "ptwhbc@77hfmq.ru", "21561227"],
  ["tdoqt625976", "BfBzK636957", "hvzhhm@77hfmq.ru", "33767411"],
  ["xysad961546", "LqOwO579619", "lhoaot@9u5go8.ru", "96585264"],
  ["imqyx053370", "LmLmG456777", "ebtdgc@9u5go8.ru", "99116256"],
  ["hwejh198469", "KcIwR041161", "dirrag@77hfmq.ru", "87868622"],
  ["rgtzv613766", "DlXtP376253", "agukbk@77hfmq.ru", "55389225"],
  ["ftgrk783921", "CeQzW075072", "hujlzq@77hfmq.ru", "32997833"],
  ["wbvpc857780", "HrAsG841666", "mtscov@77hfmq.ru", "81114363"],
  ["gsqwd786478", "PgOsQ792679", "rayjqd@77hfmq.ru", "48777343"],
  ["liqpu290262", "VpDpY746063", "fulzid@77hfmq.ru", "12477374"],
  ["auijk087291", "RdCyT985675", "autsot@9u5go8.ru", "52174242"],
  ["gfxrk831876", "HaGiU561620", "rotaiv@77hfmq.ru", "45277422"],
  ["zxcsw415307", "HzDkV078258", "iuduim@77hfmq.ru", "42218247"],
  ["ppnpu502805", "ZrAqT704834", "cyjgwl@9u5go8.ru", "77844443"],
  ["jadtt460359", "TmViM733615", "ivzveb@77hfmq.ru", "43724142"],
  ["vgucq651904", "RnHpP542431", "eixwlz@77hfmq.ru", "97533738"],
  ["kkqqt281993", "FlXzD770423", "ksosba@77hfmq.ru", "69579911"],
  ["cqdwi394849", "NhEhP912409", "gwrdgs@77hfmq.ru", "24816924"],
  ["mjhcu816371", "CoPnS200766", "eeauul@9u5go8.ru", "98282597"],
  ["rmpxm125723", "GnWkO966285", "wurldm@77hfmq.ru", "12812473"],
  ["eeudg670256", "XyLtX387442", "oxiixc@77hfmq.ru", "15765278"],
  ["jylin463143", "VlFkG686556", "hthxve@9u5go8.ru", "31743464"],
  ["pttda337108", "YtMyP772913", "tcpmoq@77hfmq.ru", "61625859"],
  ["muqbm497709", "ZkQvJ106635", "cobxdj@9u5go8.ru", "75152127"],
  ["vkzoh709782", "ZvQbX131580", "uavxfc@9u5go8.ru", "78444245"],
];

const store = require('../steamstore');

// stock fijo; lo que cambia (que cuentas ya se dieron y los enfriamientos) vive en
// steamstore.js, guardado en un mensaje del canal de staff para sobrevivir a los
// reinicios de Render (que no tiene disco).
const ACCOUNTS = SEED.map(([login, password, email, emailPassword]) => ({ login, password, email, emailPassword }));
const TOTAL = ACCOUNTS.length;

function fmtLeft(ms) {
  const m = Math.ceil(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

function dmText(a) {
  return [
    '🎮 **Tu cuenta de Steam**',
    '',
    `**Usuario:** \`${a.login}\``,
    `**Contraseña:** \`${a.password}\``,
    '',
    `📧 **Correo:** \`${a.email}\``,
    `**Contraseña del correo:** \`${a.emailPassword}\``,
    `**Webmail:** ${WEBMAIL}`,
    '',
    '> 🔒 Cambia la contraseña en cuanto entres y no compartas la cuenta con nadie.',
    '> ⚠️ Esta cuenta es de un solo uso: si la compartes o la pierdes, no hay reemplazo.',
  ].join('\n');
}

module.exports = {
  name: 'steam',
  type: 'slash',
  data: {
    name: 'steam',
    description: 'recibir una cuenta de Steam por privado (solo staff)',
  },
  async execute(interaction, ctx) {
    if (!ctx.isAdmin(interaction.member)) {
      return interaction.reply({ content: 'no permission.', ephemeral: true });
    }

    const client = interaction.client;
    const userId = interaction.user.id;
    const ahora = Date.now();

    let state;
    try {
      state = await store.load(client);
    } catch (err) {
      console.error('[steam] no pude cargar el stock:', err.message);
      return interaction.reply({ content: '⚠️ no he podido leer el stock ahora mismo. avisa al staff.', ephemeral: true });
    }

    // enfriamiento por usuario (se guarda con el stock, asi que aguanta reinicios)
    const ultimo = Number(state.c[userId]) || 0;
    const restante = ultimo + store.COOLDOWN_MS - ahora;
    if (restante > 0) {
      return interaction.reply({
        content: `⏳ espera **${fmtLeft(restante)}** antes de pedir otra cuenta.`,
        ephemeral: true,
      });
    }

    const cuenta = ACCOUNTS.find((a) => !state.t.has(a.login));
    if (!cuenta) {
      return interaction.reply({ content: '📦 no quedan cuentas de Steam en el stock.', ephemeral: true });
    }

    // se guarda ANTES de mandar el MD: si el bot se reinicia a mitad, la cuenta
    // ya consta como entregada y nadie recibe la misma dos veces
    state.t.add(cuenta.login);
    state.c[userId] = ahora;
    try {
      await store.save(client, state);
    } catch (err) {
      state.t.delete(cuenta.login);
      delete state.c[userId];
      console.error('[steam] no pude guardar el stock:', err.message);
      return interaction.reply({ content: '⚠️ no he podido guardar el stock. inténtalo en un minuto.', ephemeral: true });
    }

    try {
      await interaction.user.send(dmText(cuenta));
    } catch (err) {
      // si no pudo mandar el MD, la cuenta vuelve al stock y no se gasta el enfriamiento
      state.t.delete(cuenta.login);
      delete state.c[userId];
      await store.save(client, state).catch(() => {});
      return interaction.reply({
        content: `⚠️ no he podido mandarte el privado (${err.message}).\nAbre los MD del servidor y vuelve a intentarlo.`,
        ephemeral: true,
      });
    }

    // el stock restante NO se muestra al usuario (ni en el embed ni en los logs)
    await ctx.logBot(client, `steam: ${interaction.user.tag} (${userId}) recibió la cuenta ${cuenta.login}`);

    const embed = new EmbedBuilder()
      .setTitle('📨 Cuenta enviada a tu privado')
      .setColor(0x57f287)
      .setDescription(
        [
          'Revisa tus **mensajes privados** con el bot: ahí está el usuario, la contraseña, el correo y el webmail.',
          '',
          '> 🕒 Puedes pedir otra dentro de **10 minutos**.',
        ].join('\n')
      )
      .setFooter({ text: 'cambia la contraseña en cuanto entres' });

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};