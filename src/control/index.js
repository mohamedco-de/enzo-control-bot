// لوحة التحكم (Control Panel): بنل واحد فيه 8 قوائم (تذكرة، شارات، تحميل، تعديل، نشر، معلومات، بطاقة، أدوات)
// الأمر: /control panel  لنشر اللوحة، و /control setup لضبط الرومات (إعلانات، استفسارات، نشر)
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  ActionRowBuilder, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, LabelBuilder,
  FileUploadBuilder, ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MediaGalleryItemBuilder, AttachmentBuilder,
  MessageFlags, SlashCommandBuilder, PermissionFlagsBits, InteractionContextType, ChannelType, Collection,
  ContainerBuilder, TextDisplayBuilder, SectionBuilder, ThumbnailBuilder, SeparatorBuilder, SeparatorSpacingSize,
} = require('discord.js');
const { loadImage, createCanvas } = require('@napi-rs/canvas');
const C = require('../utils/canvas');
const { build, ephemeral, errorMessage } = require('../tools/ui');

const CFG_FILE = path.join(__dirname, '..', '..', 'data', 'control.json');
const SNOW = (id) => Number((BigInt(id) >> 22n) + 1420070400000n);
const isId = (s) => /^\d{17,20}$/.test(String(s).trim());
const MAX_UP = 8 * 1024 * 1024;

// ---------- الإعدادات لكل سيرفر ----------
let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); } catch { /* أول تشغيل */ }
const saveCfg = () => { try { fs.writeFileSync(CFG_FILE, JSON.stringify(cfg, null, 1)); } catch (e) { console.warn('[control] save:', e.message); } };
const ROOMS = [
  ['ads', 'ads', 'روم الإعلانات (Ads)'], ['inquiry', 'inquiry', 'روم الاستفسارات (inquiry)'],
  ['pub_server', 'server', 'روم نشر السيرفرات'], ['pub_avatar', 'avatar', 'روم نشر الأفتارات'],
  ['pub_store', 'store', 'روم نشر المتاجر'], ['pub_event', 'event', 'روم نشر الفعاليات'], ['pub_tags', 'tags', 'روم نشر التاقات'],
];

// ---------- تعريف القوائم (نفس خيارات لوحة Control الأصلية) ----------
const MENUS = [
  { id: 'ticket', ph: 'اضغط هنا للتذكرة', opts: [
    ['Ads', 'نشر شات , نشر بودكاست', 'ads'], ['inquiry', 'أستفسار , أقتراح , مشكلة', 'inquiry']] },
  { id: 'badges', ph: 'اضغط هنا للشارات', opts: [
    ['Nitro Status', 'عرض تقدم شارة النيترو', 'nitro'], ['Boost Status', 'عرض تقدم شارة البوست', 'boost'],
    ['Streaming', 'عرض تقدم شارة البث', 'stream'], ['Game Time', 'عرض تقدم شارة وقت اللعب', 'time'],
    ['Game Variety', 'عرض تقدم شارة تنوع الألعاب', 'variety'], ['Account Age', 'عرض تقدم شارة عمر الحساب', 'age']] },
  { id: 'download', ph: 'اضغط هنا للتحميل', opts: [
    ['Download Video', 'تحميل فيديو من تطبيقات التواصل الأجتماعي', 'video'],
    ['Download Audio', 'تحميل صوت من تطبيقات التواصل الأجتماعي', 'audio']] },
  { id: 'edit', ph: 'اضغط هنا للتعديل', opts: [
    ['Profile', 'عرض الأفتار والبنر', 'profile'],
    ['Avatar Decoration', 'سحب زينة الحساب متحركة GIF وبأعلى جودة عبر الآيدي', 'deco'],
    ['Color Palette', 'أستخراج أبرز 5 ألوان من أي صورة مع أكواد Hex', 'palette'],
    ['Emoji / Sticker Stealer', 'سحب أي أيموجي أو ستيكر بأعلى جودة عبر الآيدي أو الأسم', 'emoji'],
    ['Circular Crop', 'قص الصورة داخل دائرة', 'fx:circle'], ['Grayscale Effect', 'تحويل الصورة الى أبيض وأسود', 'fx:gray'],
    ['Blur Effect', 'أضافة تغبيش للصورة', 'fx:blur'], ['Sepia Effect', 'أضافة تأثير سيبيا للصورة', 'fx:sepia'],
    ['Noise Effect', 'أضافة تشويش للصورة', 'fx:noise'], ['Pixelate Effect', 'أضافة تأثير البكسل للصورة', 'fx:pixel'],
    ['Scanlines Effect', 'أضافة تأثير قديم للصورة', 'fx:scan'], ['Invert Colors', 'عكس ألوان الصورة', 'fx:invert'],
    ['Increase Brightness', 'زيادة سطوع الصورة', 'fx:bright_up'], ['Decrease Brightness', 'تقليل سطوع الصورة', 'fx:bright_down'],
    ['Increase Saturation', 'زيادة تشبع الألوان', 'fx:sat_up'], ['Decrease Saturation', 'تقليل تشبع الألوان', 'fx:sat_down']] },
  { id: 'publish', ph: 'اضغط هنا للنشر', opts: [
    ['Server', 'سيرفرات السوالف , سيرفرات القيمنق', 'server'], ['Avatar', 'سيرفرات الأفتارات , سيرفرات العبارات', 'avatar'],
    ['Store', 'سيرفرات المتاجر , سيرفرات الخدمات', 'store'], ['Event', 'فعاليات كتابية , فعاليات صوتية', 'event'],
    ['Tags', 'سيرفرات التاقات , سيرفرات الكلانات', 'tags']] },
  { id: 'info', ph: 'اضغط هنا للمعلومات', opts: [
    ['Server Info', 'معلومات أي سيرفر عبر رابط الدعوة', 'server'], ['User Info', 'معلومات أي عضو عبر الآيدي', 'user']] },
  { id: 'card', ph: 'اضغط هنا للبطاقة', opts: [
    ['My Card', 'بطاقة حسابك بالأفتار والبنر والشارات', 'my'], ['Member Card', 'بطاقة أي عضو عبر الآيدي', 'member']] },
  { id: 'tools', ph: 'اضغط هنا للأدوات', opts: [
    ['Server Icon', 'سحب أيقونة أي سيرفر بأعلى جودة', 'icon'], ['Server Banner', 'سحب بنر أي سيرفر بأعلى جودة', 'banner'],
    ['Server Splash', 'سحب خلفية دعوة أي سيرفر', 'splash']] },
];

const PUB = {
  server: { label: 'Server', subs: [['chat', 'سيرفرات السوالف'], ['gaming', 'سيرفرات القيمنق']] },
  avatar: { label: 'Avatar', subs: [['avatars', 'سيرفرات الأفتارات'], ['phrases', 'سيرفرات العبارات']] },
  store: { label: 'Store', subs: [['shops', 'سيرفرات المتاجر'], ['services', 'سيرفرات الخدمات']] },
  event: { label: 'Event', subs: [['text', 'فعاليات كتابية'], ['voice', 'فعاليات صوتية']] },
  tags: { label: 'Tags', subs: [['tags', 'سيرفرات التاقات'], ['clans', 'سيرفرات الكلانات']] },
};

// ---------- البنر ----------
// البنر ينزل مرة وحدة وينكاش
let bannerBuf = null;
async function banner() {
  if (bannerBuf) return bannerBuf;
  const url = C.assetUrl('panel-logo.png');
  if (url) {
    try { const r = await fetch(url); if (r.ok) { bannerBuf = Buffer.from(await r.arrayBuffer()); return bannerBuf; } } catch { /* offline */ }
  }
  try { bannerBuf = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'panel-logo.png')); } catch { bannerBuf = null; }
  return bannerBuf;
}

// صورة التذكرة من الاستضافة (مع كاش)
let ticketBuf = null;
async function ticketImage() {
  if (ticketBuf) return ticketBuf;
  const url = C.assetUrl('ticket.png');
  if (url) {
    try { const r = await fetch(url); if (r.ok) { ticketBuf = Buffer.from(await r.arrayBuffer()); return ticketBuf; } } catch { /* offline */ }
  }
  try { ticketBuf = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'ticket.png')); } catch { ticketBuf = null; }
  return ticketBuf;
}
function glyph(g, kind, cx, cy) {
  g.save(); g.translate(cx, cy);
  g.strokeStyle = '#ffffff'; g.fillStyle = '#ffffff'; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round';
  if (kind === 'ticket') {
    g.beginPath(); g.moveTo(-26, -14); g.lineTo(26, -14); g.lineTo(26, -4); g.arc(26, 0, 5, -Math.PI / 2, Math.PI / 2, true);
    g.lineTo(26, 14); g.lineTo(-26, 14); g.lineTo(-26, 4); g.arc(-26, 0, 5, Math.PI / 2, -Math.PI / 2, true); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(8, -14); g.lineTo(8, 14); g.setLineDash([3, 5]); g.stroke(); g.setLineDash([]);
  } else if (kind === 'down') {
    g.beginPath(); g.moveTo(-28, 8); g.lineTo(-28, 24); g.lineTo(28, 24); g.lineTo(28, 8); g.stroke();
    g.beginPath(); g.moveTo(0, -26); g.lineTo(0, 12); g.moveTo(-14, -2); g.lineTo(0, 12); g.lineTo(14, -2); g.stroke();
  } else if (kind === 'edit') {
    C.rr(g, -28, -28, 56, 56, 12); g.stroke();
    g.beginPath(); g.moveTo(-10, 12); g.lineTo(-12, 20); g.lineTo(-4, 18); g.lineTo(16, -2); g.lineTo(10, -8); g.closePath(); g.stroke();
  } else if (kind === 'share') {
    g.beginPath(); g.moveTo(-26, 18); g.quadraticCurveTo(-26, -8, 6, -8); g.lineTo(6, -22); g.lineTo(30, 0); g.lineTo(6, 22); g.lineTo(6, 8); g.quadraticCurveTo(-14, 8, -26, 18); g.stroke();
  } else {
    g.beginPath();
    for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; const px = Math.cos(a) * 28, py = Math.sin(a) * 28; if (k) g.lineTo(px, py); else g.moveTo(px, py); }
    g.closePath(); g.stroke();
    g.beginPath(); g.arc(0, 0, 8, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

const BADGE_EMOJI = { nitro: '1580240649364570286', boost: '1580240652610834604', stream: '1580240656096428182', time: '1580240658805956710', variety: '1580240661662138368', age: '1580240664355147936' };
for (const k of Object.keys(BADGE_EMOJI)) BADGE_EMOJI[k] = { id: BADGE_EMOJI[k], name: 'badge_' + k };
// ---------- رسالة اللوحة ----------
async function panelMessage() {
  // البنر اختياري: لو الاستضافة ما رجّعت الصورة ننشر اللوحة بدونها بدل ما يفشل الأمر كله
  const img = await banner();
  const comps = [];
  const files = [];
  if (img) {
    comps.push(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://control-banner.jpg')));
    files.push(new AttachmentBuilder(img, { name: 'control-banner.jpg' }));
  }
  for (const m of MENUS) {
    comps.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId(`ctl:menu:${m.id}`).setPlaceholder(m.ph)
        .addOptions(m.opts.map(([label, description, value]) => ({ label, description, value, emoji: BADGE_EMOJI[value] || { id: '1580240646722162880', name: 'menu' } })))));
  }
  return { flags: MessageFlags.IsComponentsV2, components: comps, files, allowedMentions: { parse: [] } };
}

// ---------- أدوات المودال ----------
const txt = (id, { long = false, ph, req = true, max = 500 } = {}) => {
  const t = new TextInputBuilder().setCustomId(id).setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short).setRequired(req).setMaxLength(max);
  if (ph) t.setPlaceholder(ph);
  return t;
};
const tl = (label, id, o) => new LabelBuilder().setLabel(label).setTextInputComponent(txt(id, o));
const fl = (label, id) => new LabelBuilder().setLabel(label).setDescription('PNG, JPG, WEBP, GIF').setFileUploadComponent(
  new FileUploadBuilder().setCustomId(id).setRequired(true).setMinValues(1).setMaxValues(1));
const modal = (id, title, ...labels) => new ModalBuilder().setCustomId(`ctl:modal:${id}`).setTitle(title.slice(0, 45)).addLabelComponents(...labels);
const linkBtn = (label, url) => new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(String(url).slice(0, 512)));
const err = (msg) => errorMessage(msg);

async function fetchBuf(url, max = 25 * 1024 * 1024) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > max) throw new Error('الملف كبير');
  return { buf: b, type: (r.headers.get('content-type') || '').toLowerCase() };
}
const inviteCode = (s) => {
  const m = /(?:discord\.gg|discord(?:app)?\.com\/invite|discord\.com\/invite)\/([\w-]+)/i.exec(String(s)) || /^([\w-]{2,32})$/.exec(String(s).trim());
  return m ? m[1] : null;
};
async function getInvite(client, s) {
  const code = inviteCode(s);
  if (!code) throw new Error('رابط الدعوة غير صحيح. مثال: https://discord.gg/xxxx');
  try { return await client.fetchInvite(code, { withCounts: true }); } catch { throw new Error('ما لقيت هذي الدعوة أو انتهت.'); }
}
const ts = (ms, f = 'D') => `<t:${Math.floor(ms / 1000)}:${f}>`;

// ---------- مؤثرات الصور ----------
async function applyFx(buf, fx) {
  const img = await loadImage(buf);
  const s = Math.min(1, 2048 / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
  if (fx === 'circle') {
    const d = Math.min(w, h);
    const c = createCanvas(d, d), x = c.getContext('2d');
    x.beginPath(); x.arc(d / 2, d / 2, d / 2, 0, Math.PI * 2); x.closePath(); x.clip();
    x.drawImage(img, (w - d) / -2, (h - d) / -2, w, h);
    return c.toBuffer('image/png');
  }
  const c = createCanvas(w, h), x = c.getContext('2d');
  if (fx === 'blur') {
    x.filter = `blur(${Math.max(4, Math.round(Math.max(w, h) / 90))}px)`; x.drawImage(img, 0, 0, w, h);
    return c.toBuffer('image/png');
  }
  if (fx === 'pixel') {
    const bs = Math.max(6, Math.round(Math.max(w, h) / 64));
    const sw = Math.max(1, Math.round(w / bs)), sh = Math.max(1, Math.round(h / bs));
    const sm = createCanvas(sw, sh); sm.getContext('2d').drawImage(img, 0, 0, sw, sh);
    x.imageSmoothingEnabled = false; x.drawImage(sm, 0, 0, sw, sh, 0, 0, w, h);
    return c.toBuffer('image/png');
  }
  x.drawImage(img, 0, 0, w, h);
  const id = x.getImageData(0, 0, w, h), d = id.data;
  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let p = 0; p < d.length; p += 4) {
    const r = d[p], gg = d[p + 1], b = d[p + 2];
    const l = 0.299 * r + 0.587 * gg + 0.114 * b;
    switch (fx) {
      case 'gray': d[p] = d[p + 1] = d[p + 2] = l; break;
      case 'sepia': d[p] = clamp(r * 0.393 + gg * 0.769 + b * 0.189); d[p + 1] = clamp(r * 0.349 + gg * 0.686 + b * 0.168); d[p + 2] = clamp(r * 0.272 + gg * 0.534 + b * 0.131); break;
      case 'noise': { const n = (Math.random() - 0.5) * 80; d[p] = clamp(r + n); d[p + 1] = clamp(gg + n); d[p + 2] = clamp(b + n); break; }
      case 'invert': d[p] = 255 - r; d[p + 1] = 255 - gg; d[p + 2] = 255 - b; break;
      case 'bright_up': d[p] = clamp(r * 1.3 + 12); d[p + 1] = clamp(gg * 1.3 + 12); d[p + 2] = clamp(b * 1.3 + 12); break;
      case 'bright_down': d[p] = r * 0.7; d[p + 1] = gg * 0.7; d[p + 2] = b * 0.7; break;
      case 'sat_up': d[p] = clamp(l + (r - l) * 1.7); d[p + 1] = clamp(l + (gg - l) * 1.7); d[p + 2] = clamp(l + (b - l) * 1.7); break;
      case 'sat_down': d[p] = clamp(l + (r - l) * 0.4); d[p + 1] = clamp(l + (gg - l) * 0.4); d[p + 2] = clamp(l + (b - l) * 0.4); break;
      case 'scan': {
        const row = Math.floor(p / 4 / w);
        const k = row % 4 < 2 ? 1 : 0.55;
        d[p] = clamp(r * k * 1.04); d[p + 1] = clamp(gg * k); d[p + 2] = clamp(b * k * 1.04); break;
      }
      default: break;
    }
  }
  x.putImageData(id, 0, 0);
  if (fx === 'scan') { // لمسة قديمة: تدرج ظلال بالأطراف
    const vg = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)');
    x.fillStyle = vg; x.fillRect(0, 0, w, h);
  }
  return c.toBuffer('image/png');
}
const FX_TITLE = { circle: 'Circular Crop', gray: 'Grayscale Effect', blur: 'Blur Effect', sepia: 'Sepia Effect', noise: 'Noise Effect', pixel: 'Pixelate Effect', scan: 'Scanlines Effect', invert: 'Invert Colors', bright_up: 'Increase Brightness', bright_down: 'Decrease Brightness', sat_up: 'Increase Saturation', sat_down: 'Decrease Saturation' };

// ---------- تحويل APNG لـ GIF (زينة الحساب) ----------
async function decoToGif(assetUrl) {
  try {
    const UPNG = require('upng-js');
    const { GIFEncoder, quantize, applyPalette } = require('gifenc');
    const { buf } = await fetchBuf(assetUrl);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const png = UPNG.decode(ab);
    const frames = UPNG.toRGBA8(png);
    if (!frames || frames.length < 2) return null;
    const enc = GIFEncoder();
    const W = png.width, H = png.height;
    for (let k = 0; k < frames.length; k++) {
      const rgba = new Uint8Array(frames[k]);
      const palette = quantize(rgba, 255, { format: 'rgba4444', oneBitAlpha: true });
      const index = applyPalette(rgba, palette, 'rgba4444');
      const ti = palette.findIndex((c) => c[3] === 0);
      enc.writeFrame(index, W, H, { palette, delay: png.frames[k]?.delay || 50, transparent: ti >= 0, transparentIndex: ti >= 0 ? ti : 0, dispose: 2 });
    }
    enc.finish();
    return Buffer.from(enc.bytes());
  } catch (e) { console.warn('[control] deco gif:', e.message); return null; }
}


// ---------- التذاكر ----------
const ownerOf = (c) => c.permissionOverwrites.cache.find((o) => o.type === 1 && o.id !== c.client.user.id)?.id;
const isStaff = (m) => !!m && (m.permissions.has(PermissionFlagsBits.ManageChannels) || m.guild.ownerId === m.id);
async function openTicket(i, kind) {
  const g = i.guild;
  const old = g.channels.cache.find((c) => c.type === ChannelType.GuildText && c.parent?.name === 'Tickets' && ownerOf(c) === i.user.id);
  if (old) return i.update({ content: 'لديك تذكرة مفتوحة بالفعل! أغلقها أولاً قبل فتح تذكرة جديدة.', components: [] });
  if (!g.members.me?.permissions.has(PermissionFlagsBits.ManageChannels)) return i.update({ content: 'ما أقدر أفتح تذكرة هنا. البوت يحتاج صلاحية إدارة القنوات.', components: [] });
  await i.update({ content: 'يتم فتح التذكرة...', components: [] });
  let cat = g.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === 'Tickets');
  if (!cat) cat = await g.channels.create({ name: 'Tickets', type: ChannelType.GuildCategory, permissionOverwrites: [{ id: g.id, deny: [PermissionFlagsBits.ViewChannel] }] });
  const name = `${kind === 'ads' ? 'ads' : 'inquiry'}-${Math.random().toString(16).slice(2, 6)}`;
  const ch = await g.channels.create({ name, type: ChannelType.GuildText, parent: cat.id, permissionOverwrites: [
    { id: g.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: i.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
    { id: i.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels] }] });
  const btn = (id, label, emoji) => new ButtonBuilder().setCustomId(`ctl:tb:${id}`).setLabel(label).setStyle(ButtonStyle.Secondary).setEmoji(emoji);
  const row = new ActionRowBuilder().addComponents(
    btn('close', 'أغلاق', { id: '1580240672634568768', name: 'tk_close' }),
    btn('alert', 'تنبيه', { id: '1580240684202598501', name: 'tk_alert' }),
    btn('add', 'اضافه', { id: '1580240686924570726', name: 'tk_add' }));
  const tbuf = await ticketImage();
  await ch.send({ content: `<@${i.user.id}>`, components: [row], files: tbuf ? [new AttachmentBuilder(tbuf, { name: 'ticket.png' })] : [], allowedMentions: { users: [i.user.id] } });
  return i.followUp({ content: `<#${ch.id}> ➜ تم فتح تذكرتك`, flags: MessageFlags.Ephemeral });
}
async function ticketBtn(i) {
  if (!isStaff(i.member)) return i.reply({ content: 'ما معك صلاحية.', flags: MessageFlags.Ephemeral });
  const act = i.customId.split(':')[2];
  const owner = ownerOf(i.channel);
  if (act === 'close') {
    const E = { 3: '<:cdw_3:1580240697502732408>', 2: '<:cdw_2:1580240700258390168>', 1: '<:cdw_1:1580240703097671851>' };
    const T = (n) => `سيتم إغلاق التذكرة بعــــد 3 ثواني ${E[n]}`;
    await i.reply({ content: T(3) });
    const ch = i.channel;
    for (const n of [2, 1]) { await new Promise((r) => setTimeout(r, 1000)); await i.editReply({ content: T(n) }).catch(() => {}); }
    await new Promise((r) => setTimeout(r, 1000));
    return ch.delete().catch(() => {});
  }
  if (act === 'alert') {
    await i.client.users.fetch(owner).then((u) => u.send(`تنبيه من التذكرة <#${i.channel.id}>`)).catch(() => {});
    return i.reply({ content: 'تم إرسال التنبيه.', flags: MessageFlags.Ephemeral });
  }
  return i.reply({ content: 'منشن الشخص اللي تبي تضيفه.', flags: MessageFlags.Ephemeral });
}

// ---------- القوائم ----------
async function onMenu(i) {
  const id = i.customId.split(':')[2];
  const v = i.values[0];
  const resetLater = () => setTimeout(async () => { try { await i.message.edit(await panelMessage()); } catch { /* ignore */ } }, 600);
  resetLater();
  const bad = (s) => i.reply(ephemeral(err(s)));
  if (id === 'ticket') {
    return i.reply({ content: 'هل أنت متأكد من فتح التذكرة؟', flags: MessageFlags.Ephemeral, components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ctl:tk:yes:' + v).setLabel('نعم').setStyle(ButtonStyle.Secondary).setEmoji({ id: '1580240666888241329', name: 'tk_yes' }),
      new ButtonBuilder().setCustomId('ctl:tk:no').setLabel('لا').setStyle(ButtonStyle.Secondary).setEmoji({ id: '1580240669526724843', name: 'tk_no' }))] });
  }
  if (id === 'badges') return require('./badgeStatus').run(i, v);
  if (id === 'download') {
    if (v === 'video') return require('../tools/tools').TOOLS.download.start(i);
    return i.showModal(modal('dlaudio', 'Download Audio', tl('رابط الفيديو أو الصوت', 'link', { ph: 'https://...', max: 500 })));
  }
  if (id === 'edit') {
    if (v === 'profile') return i.showModal(modal('profile', 'Profile', tl('آيدي العضو (فاضي = أنت)', 'uid', { req: false, ph: '123456789012345678', max: 20 })));
    if (v === 'deco') return i.showModal(modal('deco', 'Avatar Decoration', tl('آيدي العضو', 'uid', { ph: '123456789012345678', max: 20 })));
    if (v === 'palette') return require('../tools/tools').TOOLS.palette.start(i);
    if (v === 'emoji') return i.showModal(modal('emoji', 'Emoji / Sticker Stealer', tl('الآيدي أو الأسم', 'q', { ph: 'ID أو اسم', max: 100 })));
    if (v.startsWith('fx:')) { const fx = v.slice(3); return i.showModal(modal(`fx:${fx}`, FX_TITLE[fx], fl('الصورة', 'file'))); }
  }
  if (id === 'publish') {
    const p = PUB[v];
    return i.showModal(modal(`pub:${v}`, `${p.label}`, tl('رابط السيرفر', 'link', { ph: 'https://discord.gg/...', max: 200 })));
  }
  if (id === 'info') {
    if (v === 'server') return i.showModal(modal('sinfo', 'Server Info', tl('رابط الدعوة', 'link', { ph: 'https://discord.gg/...', max: 200 })));
    return i.showModal(modal('uinfo', 'معلومات عضو', tl('آيدي العضو', 'uid', { ph: '123456789012345678', max: 20 })));
  }
  if (id === 'card') {
    if (v === 'my') { await i.deferReply({ flags: MessageFlags.Ephemeral }); return require('./card').sendControlCard(i, i.user.id).catch((e) => { console.error('[control] card', e); return i.editReply(err('صار خطأ أثناء إنشاء البطاقة.')); }); }
    return i.showModal(modal('mcard', 'Member Card', tl('آيدي العضو', 'uid', { ph: '123456789012345678', max: 20 })));
  }
  if (id === 'tools') return i.showModal(modal(`srv:${v}`, v === 'icon' ? 'Server Icon' : v === 'banner' ? 'Server Banner' : 'Server Splash', tl('رابط الدعوة', 'link', { ph: 'https://discord.gg/...', max: 200 })));
  return bad('خيار غير معروف.');
}

// ---------- المودالات ----------
const cooldown = new Map();
const onCooldown = (key, ms) => { const t = cooldown.get(key) || 0; if (Date.now() - t < ms) return Math.ceil((ms - (Date.now() - t)) / 1000); cooldown.set(key, Date.now()); return 0; };
const roomOf = async (i, key) => { const id = cfg[i.guildId]?.[key]; if (!id) return null; const c = await i.client.channels.fetch(id).catch(() => null); return c && c.guildId === i.guildId ? c : null; };
const okUrl = (s) => { try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };

async function userCard(i, user, extra = []) {
  const created = user.createdTimestamp;
  const flags = user.flags?.toArray?.() || [];
  const lines = [
    `**${user.globalName || user.username}**  \`@${user.username}\`${user.bot ? '  ·  BOT' : ''}`,
    `**ID:** \`${user.id}\``,
    `**Created:** ${ts(created, 'F')} (${ts(created, 'R')})`,
    flags.length ? `**Badges:** ${flags.join(', ')}` : null,
    user.hexAccentColor ? `**Accent:** \`${user.hexAccentColor}\`` : null,
    user.primaryGuild?.tag ? `**Server tag:** \`${user.primaryGuild.tag}\`` : null,
    user.avatarDecorationData ? '**Avatar decoration:** yes' : null,
    ...extra,
  ].filter(Boolean).join('\n');
  const c = new ContainerBuilder();
  c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(lines))
    .setThumbnailAccessory(new ThumbnailBuilder().setURL(user.displayAvatarURL({ size: 512 }))));
  const ban = user.bannerURL?.({ size: 1024 });
  if (ban) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(ban)));
  return { flags: MessageFlags.IsComponentsV2, components: [c], allowedMentions: { parse: [] } };
}

const MODALS = {
  async ads(i) {
    const wait = onCooldown(`ads:${i.guildId}:${i.user.id}`, 120000);
    if (wait) return i.reply(ephemeral(err(`انتظر ${wait} ثانية قبل إعلان ثاني.`)));
    const room = await roomOf(i, 'ads');
    if (!room) return i.reply(ephemeral(err('روم الإعلانات ما انضبط. الأدمن يستخدم `/control setup`.')));
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const img = okUrl(i.fields.getTextInputValue('image') || '');
    const blocks = [`## Ads`, i.fields.getTextInputValue('text'), { sep: true }, `-# بواسطة <@${i.user.id}>`];
    if (img) blocks.splice(2, 0, { imageUrl: img });
    await room.send(build(blocks));
    return i.editReply(build([`تم نشر إعلانك في <#${room.id}>`]));
  },
  async inquiry(i) {
    const room = await roomOf(i, 'inquiry');
    if (!room) return i.reply(ephemeral(err('روم الاستفسارات ما انضبط. الأدمن يستخدم `/control setup`.')));
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const kind = i.fields.getStringSelectValues('kind')?.[0] || 'question';
    const names = { question: 'أستفسار', suggestion: 'أقتراح', problem: 'مشكلة' };
    await room.send(build([`## ${names[kind]}`, i.fields.getTextInputValue('text'), { sep: true }, `-# من <@${i.user.id}> (\`${i.user.id}\`)`]));
    return i.editReply(build(['وصلت رسالتك للإدارة.']));
  },
  async dlaudio(i) {
    const core = require('../utils/downloader');
    const url = core.parseUrl(i.fields.getTextInputValue('link'));
    if (!url) return i.reply({ content: 'أرسل رابط عام صحيح (يبدأ بـ https://).', flags: MessageFlags.Ephemeral });
    if (core.busy.has(i.user.id)) return i.reply({ content: 'عندك تحميل شغال، انتظر ينتهي.', flags: MessageFlags.Ephemeral });
    core.busy.add(i.user.id);
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dla-'));
    try {
      await i.editReply(build(['**Downloading audio...**', '-# انتظر شوي، يطلع الصوت هنا لما يخلص.']));
      await core.ensureBinary().catch(() => {});
      const limit = core.maxMB({ guild: i.guild });
      let file = null;
      const isYt = /(^|\.)(youtube\.com|youtu\.be)$/i.test(new URL(url).hostname);
      if (isYt) { try { file = await require('../utils/loader').download(url, limit, dir, ['mp3']); } catch (e) { console.warn('[control] loader audio:', e.message); } }
      if (!file) {
        const out = await core.run(['--no-playlist', '--no-warnings', '-q', '--restrict-filenames', '-f', `bestaudio[ext=m4a][filesize<${limit}M]/bestaudio[filesize<${limit}M]/bestaudio`,
          '-o', path.join(dir, '%(id)s.%(ext)s'), '--print', 'after_move:filepath', '--', url]);
        file = out.trim().split('\n').pop();
      }
      if (!file || !fs.existsSync(file)) throw new Error('no file');
      const size = fs.statSync(file).size;
      if (size > limit * 1024 * 1024) return await i.editReply(err(`الملف (${(size / 1048576).toFixed(1)}MB) أكبر من حد الرفع (${limit}MB).`));
      const name = path.basename(file);
      const m = build(['**Download complete**', `-# Audio • ${(size / 1048576).toFixed(1)} MB`, { file: { buffer: fs.readFileSync(file), name } }, { sep: true }]);
      m.components.push(linkBtn('Original link', url));
      await i.editReply(m);
    } catch (e) {
      console.error('[control] audio', e.stderr || e.message);
      await i.editReply(err(core.friendlyError(e))).catch(() => {});
    } finally { core.busy.delete(i.user.id); fs.rm(dir, { recursive: true, force: true }, () => {}); }
  },
  async profile(i) {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const raw = i.fields.getTextInputValue('uid').trim();
    if (raw && !isId(raw)) return i.editReply(err('الآيدي غير صحيح.'));
    const user = await i.client.users.fetch(raw || i.user.id, { force: true }).catch(() => null);
    if (!user) return i.editReply(err('ما لقيت هذا العضو.'));
    const av = user.displayAvatarURL({ size: 4096 });
    const ban = user.bannerURL({ size: 4096 });
    const c = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${user.globalName || user.username}**  \`${user.id}\`\n**Avatar**`));
    c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(av)));
    if (ban) {
      c.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
      c.addTextDisplayComponents(new TextDisplayBuilder().setContent('**Banner**'));
      c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(ban)));
    } else if (user.hexAccentColor) {
      c.addTextDisplayComponents(new TextDisplayBuilder().setContent(`لا يوجد بنر. لون الحساب: \`${user.hexAccentColor}\``));
    } else c.addTextDisplayComponents(new TextDisplayBuilder().setContent('لا يوجد بنر.'));
    const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Avatar').setURL(av));
    if (ban) row.addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Banner').setURL(ban));
    return i.editReply({ flags: MessageFlags.IsComponentsV2, components: [c, row], allowedMentions: { parse: [] } });
  },
  async deco(i) {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const raw = i.fields.getTextInputValue('uid').trim();
    if (!isId(raw)) return i.editReply(err('الآيدي غير صحيح.'));
    const user = await i.client.users.fetch(raw, { force: true }).catch(() => null);
    if (!user) return i.editReply(err('ما لقيت هذا العضو.'));
    const asset = user.avatarDecorationData?.asset;
    if (!asset) return i.editReply(err('هذا العضو ما عنده زينة حساب.'));
    const url = `https://cdn.discordapp.com/avatar-decoration-presets/${asset}.png?size=4096&passthrough=true`;
    const gif = await decoToGif(url);
    let files; let mediaName;
    if (gif && gif.length < MAX_UP) { mediaName = 'decoration.gif'; files = [{ buffer: gif, name: mediaName }]; } else {
      const { buf } = await fetchBuf(url); mediaName = 'decoration.png'; files = [{ buffer: buf, name: mediaName }];
    }
    const m = build([`**Avatar Decoration**  \`${user.globalName || user.username}\``, { image: files[0] }]);
    m.components.push(linkBtn('Original', url));
    return i.editReply(m);
  },
  async emoji(i) {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const q = i.fields.getTextInputValue('q').trim().replace(/^<a?:\w+:(\d+)>$/, '$1');
    const out = [];
    const tryEmoji = async (id) => {
      for (const ext of ['gif', 'png']) {
        const r = await fetch(`https://cdn.discordapp.com/emojis/${id}.${ext}?size=512&quality=lossless`).catch(() => null);
        const type = r?.headers.get('content-type') || '';
        if (r?.ok && type.startsWith('image/') && (ext === 'png' || type.includes('gif'))) {
          const buf = Buffer.from(await r.arrayBuffer());
          if (ext === 'gif' && type.includes('gif') === false) continue;
          return { buffer: buf, name: `emoji-${id}.${ext}`, label: 'Emoji' };
        }
      }
      return null;
    };
    const trySticker = async (id) => {
      const r = await fetch(`https://media.discordapp.net/stickers/${id}.png?size=1024`).catch(() => null);
      if (r?.ok && (r.headers.get('content-type') || '').startsWith('image/')) return { buffer: Buffer.from(await r.arrayBuffer()), name: `sticker-${id}.png`, label: 'Sticker' };
      return null;
    };
    if (isId(q)) {
      const e = await tryEmoji(q) || await trySticker(q);
      if (e) out.push(e);
    } else {
      const name = q.toLowerCase();
      const g = i.guild;
      if (g) {
        await g.emojis.fetch().catch(() => {}); await g.stickers.fetch().catch(() => {});
        const em = [...g.emojis.cache.values()].filter((e) => e.name.toLowerCase() === name).concat([...g.emojis.cache.values()].filter((e) => e.name.toLowerCase() !== name && e.name.toLowerCase().includes(name)));
        for (const e of em.slice(0, 4)) { const r = await tryEmoji(e.id); if (r) out.push({ ...r, label: `Emoji :${e.name}:` }); }
        const st = [...g.stickers.cache.values()].filter((s) => s.name.toLowerCase().includes(name));
        for (const s of st.slice(0, 2)) { const r = await trySticker(s.id); if (r) out.push({ ...r, label: `Sticker ${s.name}` }); }
      }
    }
    if (!out.length) return i.editReply(err('ما لقيت إيموجي أو ستيكر بهذا الآيدي أو الأسم. الأسم يبحث في هذا السيرفر بس، والآيدي يشتغل لأي سيرفر.'));
    const blocks = [];
    out.forEach((o, n) => { if (n) blocks.push({ sep: true }); blocks.push(`**${o.label}**`, { image: o }); });
    const m = build(blocks.slice(0, 18));
    return i.editReply(m);
  },
  async sinfo(i) {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const inv = await getInvite(i.client, i.fields.getTextInputValue('link')).catch((e) => e);
    if (inv instanceof Error) return i.editReply(err(inv.message));
    const g = inv.guild;
    if (!g) return i.editReply(err('هذي الدعوة مو لسيرفر.'));
    return require('./card').sendServerCard(i, inv).catch((e) => { console.error('[control] sinfo', e); return i.editReply(err('تعذر عرض معلومات السيرفر.')); });
  },
  async uinfo(i) {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const raw = i.fields.getTextInputValue('uid').trim();
    if (!isId(raw)) return i.editReply(err('الآيدي غير صحيح.'));
    return require('./card').sendInfoCard(i, raw).catch((e) => { console.error('[control] uinfo', e); return i.editReply(err('ما لقيت هذا العضو.')); });
  },
  async mcard(i) {
    const raw = i.fields.getTextInputValue('uid').trim();
    if (!isId(raw)) return i.reply(ephemeral(err('الآيدي غير صحيح.')));
    await i.deferReply({ flags: MessageFlags.Ephemeral }); return require('./card').sendControlCard(i, raw).catch((e) => { console.error('[control] card', e); return i.editReply(err('ما لقيت هذا المستخدم.')); });
  },
};

async function srvAsset(i, kind) {
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const inv = await getInvite(i.client, i.fields.getTextInputValue('link')).catch((e) => e);
  if (inv instanceof Error) return i.editReply(err(inv.message));
  const g = inv.guild;
  const url = kind === 'icon' ? g?.iconURL?.({ size: 4096 }) : kind === 'banner' ? g?.bannerURL?.({ size: 4096 }) : g?.splashURL?.({ size: 4096 });
  const names = { icon: 'Server Icon', banner: 'Server Banner', splash: 'Server Splash' };
  if (!url) return i.editReply(err(`هذا السيرفر (${g?.name}) ما عنده ${kind === 'icon' ? 'أيقونة' : kind === 'banner' ? 'بنر' : 'خلفية دعوة'}.`));
  const { buf } = await fetchBuf(url);
  const ext = /\.(gif|png|webp|jpg|jpeg)/i.exec(url)?.[1] || 'png';
  const name = `${kind}-${g.id}.${ext}`;
  const m = build([`**${names[kind]}**  ${g.name}`, { image: { buffer: buf, name } }]);
  m.components.push(linkBtn('Open original', url));
  return i.editReply(m);
}

// ---------- منشور النشر (نفس شكل Control الأصلي: صورة + وصف + زر الاسم + Info) ----------
const PUB_FILE = path.join(__dirname, '..', '..', 'data', 'publish.json');
let pubRec = {};
try { pubRec = JSON.parse(fs.readFileSync(PUB_FILE, 'utf8')); } catch { /* أول تشغيل */ }
const savePub = () => { try { fs.writeFileSync(PUB_FILE, JSON.stringify(pubRec, null, 1)); } catch (e) { console.warn('[control] save pub:', e.message); } };
const pubKey = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let infoEmo = null;
async function infoEmoji(client) {
  if (infoEmo !== null) return infoEmo || null;
  try {
    const appId = client.application.id;
    const H = { Authorization: `Bot ${client.token}`, 'Content-Type': 'application/json' };
    const r = await fetch(`https://discord.com/api/v10/applications/${appId}/emojis`, { headers: H });
    const d = await r.json();
    let e = (d.items || []).find((x) => x.name === 'info');
    if (!e) {
      const infoUrl = C.assetUrl('info.png');
      let infoBuf = null;
      if (infoUrl) { try { const ir = await fetch(infoUrl); if (ir.ok) infoBuf = Buffer.from(await ir.arrayBuffer()); } catch { /* offline */ } }
      if (!infoBuf) infoBuf = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'info.png'));
      const img = `data:image/png;base64,${infoBuf.toString('base64')}`;
      const c = await fetch(`https://discord.com/api/v10/applications/${appId}/emojis`, { method: 'POST', headers: H, body: JSON.stringify({ name: 'info', image: img }) });
      e = await c.json();
      if (!e?.id) throw new Error(e?.message || 'create failed');
    }
    infoEmo = { id: e.id, name: e.name || 'info' };
  } catch (err) { console.warn('[control] info emoji:', err.message); infoEmo = false; }
  return infoEmo || null;
}

// أيقونة السيرفر كإيموجي دائري (نفس طريقة إيموجي Info) — بالهاش حق الأيقونة عشان ما يتكرر
const srvEmo = new Map();
async function serverEmoji(client, g) {
  const iconUrl = g?.iconURL?.({ size: 128, extension: 'png' });
  if (!iconUrl) return null;
  const name = `srv_${String(g.icon).replace(/[^A-Za-z0-9]/g, '').slice(0, 24)}`;
  if (srvEmo.has(name)) return srvEmo.get(name);
  try {
    const appId = client.application.id;
    const H = { Authorization: `Bot ${client.token}`, 'Content-Type': 'application/json' };
    const r = await fetch(`https://discord.com/api/v10/applications/${appId}/emojis`, { headers: H });
    const d = await r.json();
    let e = (d.items || []).find((x) => x.name === name);
    if (!e) {
      const src = await loadImage(iconUrl);
      const cv = createCanvas(128, 128); const c = cv.getContext('2d');
      c.beginPath(); c.arc(64, 64, 64, 0, Math.PI * 2); c.closePath(); c.clip();
      c.drawImage(src, 0, 0, 128, 128);
      const img = `data:image/png;base64,${cv.toBuffer('image/png').toString('base64')}`;
      const cr = await fetch(`https://discord.com/api/v10/applications/${appId}/emojis`, { method: 'POST', headers: H, body: JSON.stringify({ name, image: img }) });
      e = await cr.json();
      if (!e?.id) throw new Error(e?.message || 'create failed');
    }
    const out = { id: e.id, name: e.name || name };
    srvEmo.set(name, out);
    return out;
  } catch (err) { console.warn('[control] server emoji:', err.message); srvEmo.set(name, null); return null; }
}

async function publishPost(client, { type, sub, link }) {
  const p = PUB[type];
  if (!p) throw new Error('نوع النشر غير معروف.');
  const code = inviteCode(link);
  const join0 = okUrl(link);
  if (!code && !join0) throw new Error('الرابط غير صحيح.');
  let inv = null;
  if (code) {
    inv = await getInvite(client, link).catch(() => null);
    if (!inv) throw new Error('رابط الدعوة غير صحيح أو انتهت صلاحيته.');
  }
  const join = inv ? `https://discord.gg/${inv.code}` : join0;
  const g = inv?.guild || null;
  const title = String(g?.name || p.label).slice(0, 80);
  const src = g?.bannerURL?.({ size: 1024, extension: 'png' }) || g?.splashURL?.({ size: 1024, extension: 'png' }) || g?.iconURL?.({ size: 1024, extension: 'png' });
  const emoji = await infoEmoji(client);
  const gEmoji = await serverEmoji(client, g);
  const key = pubKey();
  const info = new ButtonBuilder().setStyle(ButtonStyle.Primary).setCustomId(`ctl:pubinfo:${key}`).setLabel('Info');
  if (emoji) info.setEmoji(emoji);
  const open = new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(join).setLabel(title);
  if (gEmoji) open.setEmoji(gEmoji);
  const row = new ActionRowBuilder().addComponents(open, info);
  const comps = [];
  const payload = { flags: MessageFlags.IsComponentsV2, components: comps, allowedMentions: { parse: [] } };
  if (src) {
    const { buf } = await fetchBuf(src);
    payload.files = [new AttachmentBuilder(buf, { name: 'banner.png' })];
    comps.push(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://banner.png')));
  }
  comps.push(row);
  return { payload, key, record: { by: null, type, sub: sub || p.subs[0][0], name: title, invite: join, at: Date.now() } };
}

async function publish(i, type) {
  const p = PUB[type];
  const sub = p.subs[0][0];
  const room = await roomOf(i, `pub_${type}`);
  if (!room) return i.reply(ephemeral(err(`${ROOMS.find((r) => r[2] && r[1] === type)?.[2] || 'روم النشر'} ما انضبط. الأدمن يستخدم \`/control setup\`.`)));
  const wait = onCooldown(`pub:${i.guildId}:${i.user.id}:${type}`, 180000);
  if (wait) return i.reply(ephemeral(err(`انتظر ${wait} ثانية قبل النشر مرة ثانية.`)));
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const link = i.fields.getTextInputValue('link').trim();
  let built;
  try { built = await publishPost(i.client, { type, sub, link }); }
  catch (e) { return i.editReply(err(e.message)); }
  built.record.by = i.user.id;
  await room.send(built.payload);
  pubRec[built.key] = built.record; savePub();
  return i.editReply(build([`تم النشر في <#${room.id}>`]));
}

// أمر النشر في روم يحدده بنفسه
async function publishTo(i) {
  const room = i.options.getChannel('channel');
  const type = i.options.getString('type');
  const p = PUB[type];
  if (!p) return i.reply(ephemeral(err('نوع النشر غير معروف.')));
  if (!room || !room.isTextBased?.()) return i.reply(ephemeral(err('الروم غير صحيح.')));
  const sub = i.options.getString('sub') || p.subs[0][0];
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const link = i.options.getString('link').trim();
  let built;
  try { built = await publishPost(i.client, { type, sub, link }); }
  catch (e) { return i.editReply(err(e.message)); }
  built.record.by = i.user.id;
  const sent = await room.send(built.payload);
  pubRec[built.key] = built.record; savePub();
  return i.editReply(build([`تم النشر في <#${room.id}>`, `-# <https://discord.com/channels/${i.guildId}/${room.id}/${sent.id}>`]));
}

async function pubInfo(i) {
  const key = i.customId.split(':')[2];
  let r = pubRec[key];
  if (!r) { try { r = JSON.parse(fs.readFileSync(PUB_FILE, 'utf8'))[key]; } catch { /* ignore */ } }
  if (!r) return i.reply({ content: 'معلومات هذا المنشور مو محفوظة.', flags: MessageFlags.Ephemeral });
  const u = await i.client.users.fetch(r.by).catch(() => null);
  const lines = [
    '**Publish Information**',
    `**Published by:** ${u ? `<@${u.id}> (${u.username})` : '—'}`,
    `**Type:** ${r.type}`,
    `**Server:** ${r.name}`,
    `**Invite link:** ${r.invite}`,
    `**Published at:** ${ts(r.at, 'F')} (${ts(r.at, 'R')})`,
  ].join('\n');
  return i.reply({ content: lines, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
}

async function onModal(i) {
  const parts = i.customId.split(':');
  const act = parts[2];
  if (act === 'fx') {
    const fx = parts[3];
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const f = i.fields.getUploadedFiles('file')?.first();
    if (!f) return i.editReply(err('ما انرفع ملف.'));
    if (f.contentType && !f.contentType.startsWith('image/')) return i.editReply(err('ارفع صورة فقط.'));
    if (f.size > MAX_UP) return i.editReply(err('الصورة أكبر من 8MB.'));
    const { buf } = await fetchBuf(f.url);
    const out = await applyFx(buf, fx);
    return i.editReply(build([`**${FX_TITLE[fx]}**`, { image: { buffer: out, name: `${fx}.png` } }]));
  }
  if (act === 'pub') return publish(i, parts[3]);
  if (act === 'srv') return srvAsset(i, parts[3]);
  const fn = MODALS[act];
  if (!fn) return false;
  await fn(i);
  return true;
}

// ---------- الأمر /control ----------
const command = new SlashCommandBuilder()
  .setName('control').setDescription('لوحة التحكم')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((s) => s.setName('panel').setDescription('نشر لوحة التحكم بهذا الروم'))
  .addSubcommand((s) => {
    s.setName('setup').setDescription('ضبط الرومات (إعلانات، استفسارات، نشر)');
    for (const [key, , label] of ROOMS) s.addChannelOption((o) => o.setName(key.replace('_', '-')).setDescription(label).addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement));
    return s;
  })
  .addSubcommand((s) => {
    s.setName('publish').setDescription('نشر منشور في روم تحدده أنت');
    s.addChannelOption((o) => o.setName('channel').setDescription('الروم اللي ينشر فيه').setRequired(true).addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement));
    s.addStringOption((o) => o.setName('type').setDescription('نوع النشر').setRequired(true).addChoices(
      { name: 'Server', value: 'server' }, { name: 'Avatar', value: 'avatar' }, { name: 'Store', value: 'store' },
      { name: 'Event', value: 'event' }, { name: 'Tags', value: 'tags' }));
    s.addStringOption((o) => o.setName('link').setDescription('رابط الدعوة').setRequired(true));
    s.addStringOption((o) => o.setName('sub').setDescription('النوع الفرعي').addChoices(
      { name: 'سيرفرات السوالف', value: 'chat' }, { name: 'سيرفرات القيمنق', value: 'gaming' },
      { name: 'سيرفرات الأفتارات', value: 'avatars' }, { name: 'سيرفرات العبارات', value: 'phrases' },
      { name: 'سيرفرات المتاجر', value: 'shops' }, { name: 'سيرفرات الخدمات', value: 'services' },
      { name: 'فعاليات كتابية', value: 'text' }, { name: 'فعاليات صوتية', value: 'voice' },
      { name: 'سيرفرات التاقات', value: 'tags' }, { name: 'سيرفرات الكلانات', value: 'clans' }));
    return s;
  });

async function handle(i) {
  try {
    if (i.isChatInputCommand() && i.commandName === 'control') {
      const sub = i.options.getSubcommand();
      if (sub === 'panel') {
        await i.deferReply({ flags: MessageFlags.Ephemeral });
        const ch = i.channel ?? await i.client.channels.fetch(i.channelId);
        await ch.send(await panelMessage());
        await i.deleteReply().catch(() => {});
        return true;
      }
      if (sub === 'setup') {
        const g = (cfg[i.guildId] ||= {});
        for (const [key] of ROOMS) { const c = i.options.getChannel(key.replace('_', '-')); if (c) g[key] = c.id; }
        saveCfg();
        const lines = ROOMS.map(([key, , label]) => `${label}: ${g[key] ? `<#${g[key]}>` : '—'}`);
        await i.reply(ephemeral(build(['**Control setup**', { sep: true }, lines.join('\n')])));
        return true;
      }
      if (sub === 'publish') { await publishTo(i); return true; }
    }
    if (i.isStringSelectMenu() && i.customId.startsWith('ctl:menu:')) { await onMenu(i); return true; }
    if (i.isButton() && i.customId.startsWith('ctl:tb:')) { await ticketBtn(i); return true; }
    if (i.isButton() && i.customId.startsWith('ctl:tk:')) {
      const [, , ans, v] = i.customId.split(':');
      if (ans === 'no') { await i.update({ content: 'تم الإلغاء.', components: [] }); return true; }
      await openTicket(i, v); return true;
    }
    if (i.isButton() && i.customId.startsWith('ctl:ubtn:')) {
      const [, , kind, uid] = i.customId.split(':');
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      const u = await i.client.users.fetch(uid, { force: true });
      const url = kind === 'av' ? u.displayAvatarURL({ size: 4096 }) : u.bannerURL({ size: 4096 });
      if (!url) return i.editReply(err('لا يوجد بنر.')) && true;
      const { buf } = await fetchBuf(url);
      const ext = /\.(gif|png|webp|jpg|jpeg)/i.exec(url)?.[1] || 'png';
      const m = build([`**${kind === 'av' ? 'Avatar' : 'Banner'}**  ${u.globalName || u.username}`, { image: { buffer: buf, name: `${kind}-${uid}.${ext}` } }]);
      m.components.push(linkBtn('Open original', url));
      await i.editReply(m); return true;
    }
    if (i.isButton() && i.customId.startsWith('ctl:pubinfo:')) { await pubInfo(i); return true; }
    if (i.isModalSubmit() && i.customId.startsWith('ctl:modal:')) { await onModal(i); return true; }
  } catch (e) {
    console.error('[control]', e);
    const p = ephemeral(err(e.message || 'صار خطأ.'));
    try { if (i.deferred || i.replied) await i.editReply(p); else if (i.isRepliable?.()) await i.reply(p); } catch { /* ignore */ }
    return true;
  }
  return false;
}

module.exports = { command, handle, panelMessage, publishPost };
