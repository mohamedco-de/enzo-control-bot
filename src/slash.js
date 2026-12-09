// أوامر السلاش: بروفايل/نيترو/بوست/ساعات/لعب/بث/شاراتي (نفس المخرجات والكروت)، وتشتغل بس بالرومات المسموحة
const { Collection, MessageFlags } = require('discord.js');
const config = require('../config');
const { simpleMessage } = require('./ui');


const DEFS = [
  { name: 'profile', file: 'profile', desc: 'كرت البروفايل', user: true },
  { name: 'nitro', file: 'nitro', desc: 'كرت النيترو', user: true },
  { name: 'boost', file: 'boost', desc: 'كرت البوست', user: true },
  { name: 'ساعات', file: 'hours', desc: 'مستوى ساعات اللعب', user: true },
  { name: 'لعب', file: 'games', desc: 'مستوى تنوع الألعاب', user: true },
  { name: 'بث', file: 'stream', desc: 'مستوى البث', user: true },
  { name: 'شاراتي', file: 'mybadges', desc: 'شاراتك', user: false },
];


const body = () => DEFS.map((d) => ({
  name: d.name,
  description: d.desc,
  dm_permission: false,
  options: d.user ? [{ type: 6, name: 'user', name_localizations: { ar: 'العضو' }, description: 'العضو (اختياري)', required: false }] : [],
}));


async function register(client) {
  const guild = await client.guilds.fetch(config.allowedGuildId);
  const res = await guild.commands.set([]);
  console.log(`[slash] تم تسجيل ${res.size} أمر بالسيرفر: ${[...res.values()].map((c) => '/' + c.name).join(' ')}`);
  console.log(`[slash] الرومات المسموحة: ${config.allowedChannelIds.join(', ')}`);
}


async function handle(i) {
  // lavaStatus disabled
  if (!i.isChatInputCommand()) return false;
  const def = DEFS.find((d) => d.name === i.commandName);
  if (!def) return false;
  if (i.guildId !== config.allowedGuildId || !config.allowedChannelIds.includes(i.channelId)) {
    await i.reply({ ...simpleMessage('هذا الأمر يشتغل فقط بالرومات المخصصة له.'), flags: MessageFlags.Ephemeral | 32768 }).catch(() => {});
    console.log(`[slash] /${def.name} مرفوض بروم ${i.channelId}`);
    return true;
  }
  await i.deferReply().catch(() => {});
  const target = def.user ? i.options.getUser('user') : null;
  const msg = {
    client: i.client, author: i.user, guild: i.guild, channel: i.channel, channelId: i.channelId,
    content: '', mentions: { users: new Collection() },
    reply: (p) => i.editReply(p),
  };
  const _t0 = Date.now();
  try {
    await require(`./commands/${def.file}`).run(msg, target ? [target.id] : []);
    console.log(`[timing] /${def.name} ${Date.now() - _t0}ms`);
  } catch (err) {
    console.error(`[slash ${def.name}]`, err);
    await i.editReply(simpleMessage('صار خطأ أثناء إنشاء الصورة.')).catch(() => {});
  }
  return true;
}
module.exports = { register, handle };

