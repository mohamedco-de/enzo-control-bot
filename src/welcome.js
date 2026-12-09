// رسالة الترحيب: كرت صورة + سطر "Hey @العضو / by @الداعي / عدد الأعضاء". المنشن أزرق وبدون أي إشعار.
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { AttachmentBuilder, MessageFlags } = require('discord.js');
const path = require('path');
const config = require('../config');
const DEFAULT_CHANNEL = process.env.WELCOME_CHANNEL_ID || '1578747384542789644';
const fs = require('fs');
const CFG_FILE = path.join(__dirname, '..', 'data', 'control.json');
const C = require('./utils/canvas');

// روم الترحيب: من /control setup أولاً، وبعده WELCOME_CHANNEL_ID، وبعده الروم الافتراضي
function channelIdFor(guildId) {
  try {
    const cfg = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8'));
    const id = cfg && cfg[guildId] && cfg[guildId].welcome;
    if (id) return id;
  } catch { /* أول تشغيل */ }
  return DEFAULT_CHANNEL;
}
const NO_PING = { parse: [] };
const inviteUses = new Map(); // guildId -> Map(code -> {uses, inviter})

async function snapshot(guild) {
  try {
    const inv = await guild.invites.fetch();
    inviteUses.set(guild.id, new Map(inv.map((i) => [i.code, { uses: i.uses || 0, inviter: i.inviter?.id || null }])));
  } catch (e) { /* ما عنده صلاحية أو ما في دعوات */ }
}
async function findInviter(guild) {
  const before = inviteUses.get(guild.id) || new Map();
  let after;
  try { after = await guild.invites.fetch(); } catch { return null; }
  let who = null;
  for (const i of after.values()) {
    const b = before.get(i.code);
    if ((i.uses || 0) > (b ? b.uses : 0)) who = i.inviter?.id || null;
  }
  inviteUses.set(guild.id, new Map(after.map((i) => [i.code, { uses: i.uses || 0, inviter: i.inviter?.id || null }])));
  return who;
}

function ribbon(g, pts, w, c1, c2) {
  const grad = g.createLinearGradient(pts[0], pts[1], pts[6], pts[7]);
  grad.addColorStop(0, c1); grad.addColorStop(0.5, c2); grad.addColorStop(1, c1);
  g.strokeStyle = grad; g.lineWidth = w; g.lineCap = 'round';
  g.beginPath(); g.moveTo(pts[0], pts[1]); g.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]); g.stroke();
}

async function card(user) {
  const W = 1100, H = 620;
  const c = createCanvas(W, H); const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  // أمواج زرقاء
  ribbon(g, [-40, 470, 260, 80, 760, 560, 1160, 90], 90, '#16365e', '#7fb3ea');
  ribbon(g, [-40, 150, 300, 600, 700, 40, 1160, 520], 70, '#1b4678', '#a9d0f5');
  ribbon(g, [60, 640, 340, 330, 820, 380, 1120, 120], 36, '#0d2748', '#5f9be0');
  ribbon(g, [-20, 330, 380, 20, 640, 640, 1120, 330], 24, '#2b5f9e', '#d7ebff');
  // تعتيم خفيف للأطراف
  const vg = g.createRadialGradient(W / 2, H / 2, 160, W / 2, H / 2, 640);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.65)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
  // الأفتار بالنص
  const R = 175, cx = W / 2, cy = H / 2;
  g.save(); g.shadowColor = 'rgba(110,170,255,0.9)'; g.shadowBlur = 40;
  g.beginPath(); g.arc(cx, cy, R + 10, 0, Math.PI * 2); g.fillStyle = '#cfe4ff'; g.fill(); g.restore();
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
  try {
    const img = await loadImage(user.displayAvatarURL({ extension: 'png', size: 512, forceStatic: true }));
    g.drawImage(img, cx - R, cy - R, R * 2, R * 2);
  } catch { g.fillStyle = '#0b1b33'; g.fillRect(cx - R, cy - R, R * 2, R * 2); }
  g.restore();
  // علامة Enzo
  try {
    const m = await C.loadAsset('logo-shield.png');
    const mw = 220, mh = m.height * (mw / m.width);
    g.drawImage(m, 36, 28, mw, mh);
  } catch {}
  return new AttachmentBuilder(c.toBuffer('image/png'), { name: 'welcome.png' });
}

async function send(member, inviterId) {
  const ch = await member.guild.channels.fetch(channelIdFor(member.guild.id)).catch(() => null);
  if (!ch || !ch.isTextBased()) return;
  const flags = MessageFlags.SuppressNotifications;
  await ch.send({ files: [await card(member.user)], allowedMentions: NO_PING, flags });
  const lines = [`Hey <@${member.id}>`];
  if (inviterId) lines.push(`by <@${inviterId}>`);
  lines.push(String(member.guild.memberCount));
  await ch.send({ content: lines.join('\n'), allowedMentions: NO_PING, flags });
}

function init(client) {
  client.on('clientReady', async () => { for (const g of client.guilds.cache.values()) if (g.id === config.allowedGuildId) await snapshot(g); });
  client.on('inviteCreate', (i) => snapshot(i.guild));
  client.on('inviteDelete', (i) => snapshot(i.guild));
  client.on('guildMemberAdd', async (m) => {
    try {
      if (m.guild.id !== config.allowedGuildId || m.user.bot) return;
      await send(m, await findInviter(m.guild));
    } catch (e) { console.error('[welcome]', e); }
  });
}
module.exports = { init, send, card, channelIdFor };
