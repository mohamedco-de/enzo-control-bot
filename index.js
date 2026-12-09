require('dotenv').config();
const { Client, GatewayIntentBits, Events, ContainerBuilder, EmbedBuilder, REST, Routes, PermissionFlagsBits } = require('discord.js');
ContainerBuilder.prototype.setAccentColor = function () { return this; };
EmbedBuilder.prototype.setColor = function () { return this; };
const brand = require('./src/brand');
brand.install();
const { registerFonts } = require('./src/utils/canvas');
registerFonts();
require('./src/utils/canvas').preloadAssets().catch((e) => console.warn('[preload]', e.message));
const control = require('./src/control');
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildInvites], presence: { status: 'online' } });
require('./src/welcome').init(client);
client.once(Events.ClientReady, async (c) => {
  console.log(`[control] logged in as ${c.user.tag}`);
  brand.init(c).catch((e) => console.error('[brand] init:', e));
  require('./src/utils/discordApi').checkUserToken();
  try {
    const rest = new REST({ version: '10' }).setToken(process.env.BOT_TOKEN);
    await rest.put(Routes.applicationCommands(c.user.id), { body: [control.command.toJSON()] });
    console.log('[control] slash registered');
  } catch (e) { console.error('[control] register:', e.message); }
});
client.on(Events.InteractionCreate, async (i) => {
  try { if (await control.handle(i)) return; if (i.isModalSubmit() && (i.customId === 'modal:download' || i.customId === 'modal:palette')) await require('./src/tools/tools').handle(i); } catch (e) { console.error('[control]', e); }
});
// @البوت panel  -> ينشر لوحة التحكم بنفس الروم (نفس صلاحية /control panel: إدارة السيرفر)
// ما يحتاج Message Content Intent لأن الرسائل اللي تمنشن البوت يوصل محتواها
client.on(Events.MessageCreate, async (m) => {
  try {
    if (m.author.bot || !m.guild || !client.user || !m.mentions.has(client.user, { ignoreEveryone: true, ignoreRoles: true })) return;
    const text = m.content.replace(new RegExp(`<@!?${client.user.id}>`, 'g'), '').trim().toLowerCase();
    if (text !== 'panel') return;
    if (!m.member?.permissions.has(PermissionFlagsBits.ManageGuild)) return void m.reply({ content: 'ما معك صلاحية.', allowedMentions: { repliedUser: false } }).catch(() => {});
    await m.channel.send(await control.panelMessage());
    await m.delete().catch(() => {});
  } catch (e) { console.error('[control] panel:', e); }
});
process.on('unhandledRejection', (e) => console.error('[unhandled]', e && e.message));
client.login(process.env.BOT_TOKEN);
