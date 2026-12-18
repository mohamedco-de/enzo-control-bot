// فحص سريع للوحة Control: اللوحة، القوائم، المودالات، البطاقات، المؤثرات، لوحة الألوان، والتحميل.
// ما يحتاج توكن ولا اتصال بديسكورد: كل التفاعلات وهمية والصور ترسم محلياً.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCanvas } = require('@napi-rs/canvas');

process.env.BOT_TOKEN = process.env.BOT_TOKEN || 'test-token';
process.env.USER_TOKEN = process.env.USER_TOKEN || '';

const control = require('./src/control');
const badgeCard = require('./src/control/badgeCard');
const card = require('./src/control/card');
const { stateFor } = require('./src/control/badgeStatus');
const core = require('./src/utils/downloader');
const { renderPalette } = require('./src/tools/palette');
const { MessageFlags, SlashCommandBuilder } = require('discord.js');

// مقاس PNG من الهيدر بدون أي مكتبة زيادة
function pngSize(buf) {
  assert.equal(buf.slice(1, 4).toString(), 'PNG', 'المخرج مو PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

const user = {
  id: '1251047404636078112', username: 'mohamed', globalName: 'Mohamed', bot: false,
  createdTimestamp: Date.now() - 3 * 365 * 86400000, createdAt: new Date(Date.now() - 3 * 365 * 86400000),
  displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png',
  bannerURL: () => null, hexAccentColor: '#2f6fe4',
  flags: { toArray: () => ['Staff', 'ActiveDeveloper'] }, avatarDecorationData: null, primaryGuild: null,
};
const profile = {
  premium_since: new Date(Date.now() - 20 * 30 * 86400000).toISOString(),
  premium_guild_since: new Date(Date.now() - 400 * 86400000).toISOString(),
  badges: [{ id: 'premium_tenure_12_month', description: 'Nitro' }, { id: 'guild_booster_lvl9' }],
};

function fakeInteraction(over = {}) {
  const i = {
    customId: '', values: [], user: { id: '111' }, guildId: '222', channelId: '333',
    guild: {
      id: '222', ownerId: '999', name: 'G',
      channels: { cache: new Map(), create: async (o) => ({ id: 'new-chan', ...o }) },
      members: { me: { permissions: { has: () => true } }, fetch: async () => null },
    },
    channel: { id: '333', send: async () => ({ id: 'm1' }) },
    client: {
      users: { fetch: async () => user }, channels: { fetch: async () => null }, user: { id: 'bot' },
      // إيموجيات البوت: نرجّع فاضي عشان المودالات ترسم بدون طلبات شبكة
      application: { id: 'app', emojis: { fetch: async () => new Map(), create: async ({ name }) => ({ id: '1', name, toString: () => `<:${name}:1>` }) } },
    },
    message: { edit: async () => ({}) },
    deferred: false, replied: false,
    reply: async (p) => { i.replied = true; i._last = { kind: 'reply', p }; },
    update: async (p) => { i.replied = true; i._last = { kind: 'update', p }; },
    deferReply: async (p) => { i.deferred = true; i._last = { kind: 'defer', p }; },
    editReply: async (p) => { i._last = { kind: 'editReply', p }; },
    followUp: async (p) => { i._last = { kind: 'followUp', p }; },
    deleteReply: async () => ({}),
    showModal: async (m) => { i._modal = m; i._last = { kind: 'modal', p: m }; },
    isChatInputCommand: () => false, isStringSelectMenu: () => false, isButton: () => false, isModalSubmit: () => false,
    fields: {
      getTextInputValue: () => '1251047404636078112',
      getStringSelectValues: () => ['ads'],
      getUploadedFiles: () => null,
    },
  };
  return Object.assign(i, over);
}

(async () => {
  // 1) أمر /control
  const cmd = control.command.toJSON();
  assert.equal(cmd.name, 'control');
  assert.deepEqual(cmd.options.map((o) => o.name), ['panel', 'setup', 'publish']);
  assert.equal(Number(cmd.default_member_permissions), 32); // ManageGuild
  assert.deepEqual(cmd.options[1].options.map((o) => o.name),
    ['ads', 'inquiry', 'pub-server', 'pub-avatar', 'pub-store', 'pub-event', 'pub-tags']);

  // 2) اللوحة: 8 قوائم، وكل خيار داخل حدود ديسكورد
  const panel = await control.panelMessage();
  assert.equal(panel.flags, MessageFlags.IsComponentsV2);
  const selects = panel.components.filter((c) => c.toJSON().type === 1).map((c) => c.toJSON().components[0]);
  assert.equal(selects.length, 8);
  assert.deepEqual(selects.map((s) => s.custom_id), ['ctl:menu:ticket', 'ctl:menu:badges', 'ctl:menu:download', 'ctl:menu:edit', 'ctl:menu:publish', 'ctl:menu:info', 'ctl:menu:card', 'ctl:menu:tools']);
  for (const s of selects) {
    assert.ok(s.options.length >= 1 && s.options.length <= 25, `${s.custom_id}: ${s.options.length} خيار`);
    for (const o of s.options) {
      assert.ok(o.label.length <= 100 && (o.description || '').length <= 100, `${s.custom_id}/${o.label}: طول`);
      assert.ok(o.value.length <= 100);
    }
  }
  assert.ok(panel.files.length <= 1);

  // 3) كل خيار بالقوائم يفتح المودال/الرد الصح
  const MENUS = {
    ticket: { ads: 'reply', inquiry: 'reply' },
    badges: { nitro: 'reply', boost: 'reply', stream: 'reply', time: 'reply', variety: 'reply', age: 'reply' },
    download: { video: 'modal:modal:download', audio: 'modal:ctl:modal:dlaudio' },
    edit: {
      profile: 'modal:ctl:modal:profile', deco: 'modal:ctl:modal:deco', palette: 'modal:modal:palette',
      emoji: 'modal:ctl:modal:emoji', 'fx:circle': 'modal:ctl:modal:fx:circle', 'fx:invert': 'modal:ctl:modal:fx:invert',
    },
    publish: { server: 'modal:ctl:modal:pub:server', avatar: 'modal:ctl:modal:pub:avatar', store: 'modal:ctl:modal:pub:store', event: 'modal:ctl:modal:pub:event', tags: 'modal:ctl:modal:pub:tags' },
    info: { server: 'modal:ctl:modal:sinfo', user: 'modal:ctl:modal:uinfo' },
    card: { my: 'editReply', member: 'modal:ctl:modal:mcard' },
    tools: { icon: 'modal:ctl:modal:srv:icon', banner: 'modal:ctl:modal:srv:banner', splash: 'modal:ctl:modal:srv:splash' },
  };
  for (const [id, opts] of Object.entries(MENUS)) {
    for (const [value, want] of Object.entries(opts)) {
      const i = fakeInteraction({ isStringSelectMenu: () => true, customId: `ctl:menu:${id}`, values: [value] });
      await control.handle(i);
      const got = i._modal ? `modal:${i._modal.toJSON().custom_id}` : (i._last && i._last.kind);
      assert.equal(got, want, `القائمة ${id}/${value}`);
      if (want.startsWith('modal:')) {
        const json = i._modal.toJSON();
        assert.ok(json.title.length <= 45, `${json.custom_id}: عنوان المودال طويل`);
      }
    }
  }

  // 4) البطاقات (1800×750)
  for (const kind of ['nitro', 'boost', 'stream', 'time', 'variety', 'age']) {
    const st = stateFor(kind, user, profile);
    const K = { title: 'x', tag: 'x', color: '#b6ff3b', folder: kind === 'nitro' || kind === 'boost' ? kind : 'misc' };
    const png = await badgeCard.render(kind, user, st, { kind: K, folder: K.folder });
    assert.deepEqual(pngSize(png), { width: 1800, height: 750 }, `بطاقة ${kind}`);
  }
  const userCard = await card.renderControlCard(user, {});
  assert.deepEqual(pngSize(userCard), { width: 1800, height: 750 });
  const serverCard = await card.renderControlCard({ createdTimestamp: Date.now() - 400 * 86400000 }, {
    server: { name: 'Enzo Test', icon: null, banner: null, created: Date.now() - 400 * 86400000, members: 1234, online: 321, boosts: '7 · LVL 1', verif: 'متوسط', tag: 'enzo', id: '1583540937840140571', link: 'discord.gg/test' },
  });
  assert.deepEqual(pngSize(serverCard), { width: 1800, height: 750 });

  // 5) كل مؤثرات الصور + لوحة الألوان
  const src = createCanvas(320, 240);
  const sx = src.getContext('2d');
  const grad = sx.createLinearGradient(0, 0, 320, 240);
  grad.addColorStop(0, '#7c5cff'); grad.addColorStop(1, '#ffb23b');
  sx.fillStyle = grad; sx.fillRect(0, 0, 320, 240);
  const srcBuf = src.toBuffer('image/png');
  const realFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).startsWith('file://')) {
      const b = fs.readFileSync(String(url).slice(7));
      return { ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => b };
    }
    return realFetch(url);
  };
  const tmpSrc = path.join(os.tmpdir(), 'control-test-src.png');
  fs.writeFileSync(tmpSrc, srcBuf);
  try {
    for (const fx of ['circle', 'gray', 'blur', 'sepia', 'noise', 'pixel', 'scan', 'invert', 'bright_up', 'bright_down', 'sat_up', 'sat_down']) {
      const i = fakeInteraction({
        isModalSubmit: () => true, customId: `ctl:modal:fx:${fx}`,
        fields: { getUploadedFiles: () => ({ first: () => ({ url: `file://${tmpSrc}`, contentType: 'image/png', size: srcBuf.length }) }), getTextInputValue: () => '', getStringSelectValues: () => [] },
      });
      await control.handle(i);
      const files = (i._last && i._last.p && i._last.p.files) || [];
      assert.equal(files.length, 1, `مؤثر ${fx} ما رجّع صورة`);
      pngSize(files[0].attachment);
    }
  } finally {
    global.fetch = realFetch;
    fs.rmSync(tmpSrc, { force: true });
  }
  const pal = await renderPalette(srcBuf);
  assert.ok(pal.colors.length >= 2 && pal.colors.length <= 10);
  assert.deepEqual(pngSize(pal.buffer), { width: 1200, height: pngSize(pal.buffer).height });

  // 6) التحميل: فحص ffmpeg، رسائل الأخطاء، ورفض الروابط الداخلية
  assert.equal(typeof core.hasFfmpeg(), 'boolean');
  assert.equal(core.parseUrl('http://127.0.0.1/a'), null);
  assert.equal(core.parseUrl('http://192.168.1.5/v'), null);
  assert.equal(core.parseUrl('https://www.tiktok.com/@x/video/1'), 'https://www.tiktok.com/@x/video/1');
  assert.match(core.friendlyError(Object.assign(new Error('loader HTTP 403: This API needs an API key'), {})), /LOADER_API_KEY/);

  // 7) زينة الحساب: مكتبة فك APNG موجودة (كانت ناقصة والبوت ينزّل PNG ساكن بدل GIF)
  assert.doesNotThrow(() => require('upng-js'));

  console.log('OK: /control، اللوحة، 8 قوائم و32 خيار، البطاقات، 12 مؤثر، لوحة الألوان، التحميل.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
