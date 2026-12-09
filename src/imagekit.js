// أدوات صور EnzoCord (للأونر فقط):
//   .بنرات   أو .banners   -> يرسل بنر الأدوات + بنر ستايل الأسماء
//   .ايقونات أو .icons     -> يرسل لوحة بأسماء ملفات أيقونات الأدوات (assets/tools/<الاسم>.png)
// ولما يشتغل البوت أول مرة بعد التحديث يرسلهم لك خاص مرة وحدة تلقائياً.
const fs = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');
const { loadImage } = require('@napi-rs/canvas');
const C = require('./utils/canvas');
const { THEME, draw, hasCustom } = require('./tools/icons');
const nsBanner = require('./namestyle/banner');

const OWNER_ID = '1251047404636078112';
const SENT_FLAG = path.join(__dirname, '..', 'data', 'imagekit-sent.json');

let toolsBannerFn = null;
const setToolsBanner = (fn) => { toolsBannerFn = fn; };

// لوحة أيقونات الأدوات: كل أيقونة وتحتها اسم الملف اللي تحطه بدلها
async function iconSheet() {
  const keys = Object.keys(THEME);
  const cols = 6, cw = 170, chh = 150, pad = 30, head = 96;
  const rows = Math.ceil(keys.length / cols);
  const W = pad * 2 + cols * cw, H = head + rows * chh + pad;
  const c = C.createCanvas(W, H);
  const g = c.getContext('2d');
  C.drawBackground(g, W, H, '#7c5cff', '#22e5ff');
  C.text(g, 'ENZO TOOLS  |  Icons', pad, 52, { size: 34, weight: 'bold', color: '#ffffff' });
  C.text(g, 'put your PNG at  assets/tools/<name>.png  to replace an icon', pad, 80, { size: 16, color: 'rgba(255,255,255,0.55)' });
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const x = pad + (i % cols) * cw;
    const y = head + Math.floor(i / cols) * chh;
    C.glass(g, x, y, cw - 14, chh - 14, 18, 0.06);
    const img = await loadImage(draw(key)).catch(() => null);
    if (img) g.drawImage(img, x + (cw - 14) / 2 - 32, y + 16, 64, 64);
    C.text(g, key, x + (cw - 14) / 2, y + 108, { size: 17, weight: 'bold', color: '#f0f0f0', align: 'center' });
    if (hasCustom(key)) C.text(g, 'CUSTOM', x + (cw - 14) / 2, y + 126, { size: 12, weight: 'bold', color: '#57F287', align: 'center' });
  }
  return c.toBuffer('image/png');
}

const MAX_BYTES = 9.5 * 1024 * 1024; // حد الرفع الآمن

async function sendOne(target, buf, name, content) {
  if (!buf) return false;
  if (buf.length > MAX_BYTES) {
    await target.send({ content: `${content}\n(الصورة كبيرة على الرفع: ${(buf.length / 1048576).toFixed(1)}MB)` }).catch(() => {});
    return false;
  }
  await target.send({ content, files: [new AttachmentBuilder(buf, { name })], allowedMentions: { parse: [] } });
  return true;
}

async function sendBanners(target) {
  if (toolsBannerFn) {
    try { await sendOne(target, await toolsBannerFn(), 'tools-banner.png', '**بنر الأدوات** (Enzo Tools)'); } catch (e) { console.warn('[imagekit] tools banner:', e.message); }
  }
  try { await sendOne(target, await nsBanner.warm(), nsBanner.NAME, '**بنر ستايل الأسماء** (Name Style)'); } catch (e) { console.warn('[imagekit] namestyle banner:', e.message); }
}

async function sendIcons(target) {
  try { await sendOne(target, await iconSheet(), 'tools-icons.png', '**أيقونات الأدوات**: الصورة اللي تحطها باسم الأداة بـ `assets/tools/` تحل محل الأيقونة'); } catch (e) { console.warn('[imagekit] icons:', e.message); }
}

// يرسل المجموعة كاملة للأونر خاص مرة وحدة بعد التحديث
async function init(client) {
  try { if (fs.existsSync(SENT_FLAG)) return; } catch { /* نكمل */ }
  await new Promise((r) => setTimeout(r, 8000)); // نعطي البوت وقت يجهز
  const user = await client.users.fetch(OWNER_ID).catch(() => null);
  if (!user) return;
  try {
    await user.send({ content: 'هلا، هذي الصور الجديدة من **EnzoCord** :' });
    await sendBanners(user);
    await sendIcons(user);
    fs.writeFileSync(SENT_FLAG, JSON.stringify({ at: Date.now() }));
    console.log('[imagekit] تم إرسال الصور للأونر خاص');
  } catch (e) {
    console.warn('[imagekit] ما قدرت أرسل خاص (افتح الخاص للبوت أو اكتب .بنرات):', e.message);
  }
}

async function onMessage(message) {
  if (message.author.bot || message.author.id !== OWNER_ID) return false;
  const t = message.content.trim().toLowerCase();
  const wantBanners = t === '.بنرات' || t === '.banners';
  const wantIcons = t === '.ايقونات' || t === '.icons';
  if (!wantBanners && !wantIcons) return false;
  await message.channel.sendTyping().catch(() => {});
  if (wantBanners) await sendBanners(message.channel);
  if (wantIcons) await sendIcons(message.channel);
  return true;
}

module.exports = { init, onMessage, setToolsBanner, iconSheet };
