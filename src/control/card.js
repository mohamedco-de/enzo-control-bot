// Control profile card: layout copied from the original Control bot card (1800x750).
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { AttachmentBuilder } = require('discord.js');
const { fetchProfile, enrichTiers } = require('../utils/discordApi');
const { collectProfileBadgeImages } = require('../utils/badges');
const C = require('../utils/canvas');
const FD = path.join(__dirname, '..', '..', 'assets', 'fonts');
for (const [f, fam] of [['NotoSansCtl-Regular.ttf', 'CtlN'], ['IBMPlexSansArabic-Light.ttf', 'CtlL'], ['IBMPlexSansArabic-Regular.ttf', 'CtlR'], ['IBMPlexSansArabic-Medium.ttf', 'CtlM']]) {
  try { GlobalFonts.registerFromPath(path.join(FD, f), fam); } catch { /* ignore */ }
}
const BADGES = path.join(__dirname, '..', '..', 'assets', 'badges', 'profile');
const FLAG_FILE = {
  Staff: 'staff', Partner: 'partner', Hypesquad: 'hypesquad-events', BugHunterLevel1: 'bug-hunter-1', BugHunterLevel2: 'bug-hunter-2',
  HypeSquadOnlineHouse1: 'hypesquad-bravery', HypeSquadOnlineHouse2: 'hypesquad-brilliance', HypeSquadOnlineHouse3: 'hypesquad-balance',
  PremiumEarlySupporter: 'early-supporter', VerifiedDeveloper: 'verified-developer', CertifiedModerator: 'certified-moderator',
  ActiveDeveloper: 'active-developer', BotHTTPInteractions: 'bot-commands',
};
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function cover(c, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height); const dw = img.width * s; const dh = img.height * s;
  c.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
function txt(c, s, x, y, font, color, align = 'right', spacing) {
  c.font = font; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle';
  if (spacing !== undefined) c.letterSpacing = spacing;
  c.fillText(s, x, y);
  if (spacing !== undefined) c.letterSpacing = '0px';
}

async function renderControlCard(user, opts = {}) {
  const W = 1661; const H = 692; const S = 1800 / W;
  const cv = createCanvas(1800, Math.round(H * S)); const c = cv.getContext('2d');
  c.scale(S, S);
  // card
  const bg = c.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1b1b1b'); bg.addColorStop(1, '#0f0f0f');
  rr(c, 0, 0, W, H, 46); c.fillStyle = bg; c.fill();
  c.save(); rr(c, 0, 0, W, H, 46); c.clip();
  const glow = c.createRadialGradient(W * 0.75, 0, 20, W * 0.75, 0, 520); glow.addColorStop(0, 'rgba(255,255,255,0.06)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = glow; c.fillRect(0, 0, W, H); c.restore();
  // left panel
  const SV = opts.server;
  const avUrl = SV ? (SV.icon || 'https://cdn.discordapp.com/embed/avatars/0.png') : user.displayAvatarURL({ extension: 'png', size: 512, forceStatic: true });
  const banUrl = SV ? SV.banner : user.bannerURL?.({ extension: 'png', size: 1024, forceStatic: true });
  const av = await loadImage(avUrl).catch(() => null);
  const wave = await C.loadAsset('bg-wave-mono.png');
  const ban = banUrl ? await loadImage(banUrl).catch(() => null) : null;
  c.save(); rr(c, 25, 25, 609, 642, 30); c.clip();
  if (ban) cover(c, ban, 25, 25, 609, 642);
  else if (wave) cover(c, wave, 25, 25, 609, 642);
  else { c.fillStyle = '#3a3a3a'; c.fillRect(25, 25, 609, 642); }
  const mark = await C.loadAsset('logo-shield.png');
  if (mark) { const lh = 140; c.drawImage(mark, 58, 48, lh * mark.width / mark.height, lh); }
  c.restore();
  rr(c, 25, 25, 609, 642, 30); c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.06)'; c.stroke();
  // avatar
  c.beginPath(); c.arc(329, 285, 144, 0, Math.PI * 2); c.fillStyle = '#2b2b2b'; c.fill();
  if (av) { c.save(); c.beginPath(); c.arc(329, 285, 128, 0, Math.PI * 2); c.clip(); cover(c, av, 201, 157, 256, 256); c.restore(); }
  // name pill
  rr(c, 196, 518, 266, 102, 30); c.fillStyle = '#232323'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,255,255,0.08)'; c.stroke();
  const name = SV ? SV.name : (user.globalName || user.username);
  let fs = 42; c.font = `${fs}px CtlR`; while (c.measureText(name).width > 230 && fs > 20) { fs -= 2; c.font = `${fs}px CtlR`; }
  txt(c, name, 329, 557, `${fs}px CtlN, CtlR`, '#ffffff', 'center');
  if (SV) txt(c, 'SERVER', 329, 596, '15px CtlM', '#8f8f8f', 'center', '2px'); else txt(c, `@${user.username}`, 329, 596, '22px CtlN, CtlR', '#8f8f8f', 'center');
  // header
  txt(c, SV ? 'معلومات السيرفر' : opts.info ? 'معلومات العضو' : 'بطاقة الحساب', 1587, 92, '40px CtlR', '#ffffff');
  txt(c, SV ? 'SERVER INFO' : opts.info ? 'USER INFO' : 'PROFILE CARD', 1590, 136, '22px CtlM', '#e8e8e8', 'right', '3px');
  const ageMs = Date.now() - (SV ? SV.created : user.createdTimestamp); const years = Math.floor(ageMs / (365.25 * 86400000));
  const big = years >= 1 ? String(years) : String(Math.max(1, Math.floor(ageMs / (30.44 * 86400000))));
  const big2 = SV ? Number(SV.members || 0).toLocaleString('en-US') : big;
  txt(c, big2, 713, 90, '72px CtlN, CtlR', '#ffffff', 'left');
  const bw = c.measureText(big2).width;
  txt(c, SV ? 'عضو' : years >= 1 ? 'سنة' : 'شهر', 713 + bw + 16, 82, '22px CtlL', '#8f8f8f', 'left');
  txt(c, SV ? 'عدد الأعضاء' : 'عمر الحساب', 713 + bw + 16, 112, '18px CtlL', '#6f6f6f', 'left');
  c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(712, 183, 876, 2);
  // boxes
  const d = new Date(SV ? SV.created : user.createdTimestamp);
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', day: '2-digit', month: 'numeric', year: 'numeric' }).formatToParts(d);
  const pv = (t) => parts.find((x) => x.type === t).value;
  const date = `${pv('day')} ${MONTHS[Number(pv('month')) - 1]} ${pv('year')}`;
  const fmt = (ts) => { const q = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', day: '2-digit', month: 'numeric', year: 'numeric' }).formatToParts(new Date(ts)); const g = (t) => q.find((x) => x.type === t).value; return `${g('day')} ${MONTHS[Number(g('month')) - 1]} ${g('year')}`; };
  const boxes = SV ? [
    [1309, 216, 280, 133, 'المتصلين', Number(SV.online || 0).toLocaleString('en-US'), 36], [1010, 216, 280, 133, 'البوستات', SV.boosts, 36], [711, 216, 280, 133, 'تاريخ الإنشاء', date, 30],
    [1309, 368, 280, 133, 'مستوى التحقق', SV.verif, 36], [1010, 368, 280, 133, 'التاق', SV.tag, 36], [711, 368, 280, 133, 'الآيدي', SV.id, 23],
  ] : opts.info ? [
    [1309, 216, 280, 133, 'تاريخ الإنشاء', date, 36], [1010, 216, 280, 133, 'دخول السيرفر', opts.joinedTs ? fmt(opts.joinedTs) : '—', 36], [711, 216, 280, 133, 'نوع الحساب', user.bot ? 'بوت' : 'عضو', 36],
    [1309, 368, 280, 133, 'النيترو منذ', '—', 36], [1010, 368, 280, 133, 'البوست منذ', '—', 36], [711, 368, 280, 133, 'الآيدي', user.id, 23],
  ] : [
    [1160, 216, 429, 133, 'تاريخ الإنشاء', date, 40], [711, 216, 430, 133, 'الآيدي', user.id, 37],
    [1160, 368, 429, 133, 'نيترو منذ', '—', 40], [711, 368, 430, 133, 'بوست منذ', '—', 40],
  ];
  for (const [x, y, w, h, label, val, size] of boxes) {
    rr(c, x, y, w, h, 28); c.fillStyle = 'rgba(255,255,255,0.045)'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,255,255,0.07)'; c.stroke();
    txt(c, label, x + w - 26, y + 37, '20px CtlL', '#8f8f8f');
    txt(c, val, x + w - 26, y + 88, `${size}px ${val === '—' ? 'CtlL' : 'CtlN, CtlR'}`, val === '—' ? '#6f6f6f' : '#ffffff');
  }
  c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(712, 532, 876, 2);
  if (SV) {
    txt(c, 'رابط الدعوة', 1587, 595, '24px CtlR', '#ffffff');
    txt(c, SV.link, 1455, 597, '19px CtlN, CtlL', '#6f6f6f', 'right');
    return cv.toBuffer('image/png');
  }
  // badges
  let imgs;
  if (Array.isArray(opts.badgeImgs)) imgs = opts.badgeImgs; // مقروءة من بروفايل ديسكورد بالحساب المساعد
  else {
    const flags = user.flags?.toArray?.() || [];
    const files = flags.map((f) => FLAG_FILE[f]).filter(Boolean);
    imgs = (await Promise.all(files.map((f) => C.loadAsset(`badges/profile/${f}.png`)))).filter(Boolean);
  }
  txt(c, 'الشارات', 1587, 595, '30px CtlR', '#ffffff');
  if (!imgs.length) txt(c, 'لا توجد شارات', 1455, 597, '20px CtlL', '#6f6f6f', 'right');
  else {
    let x = 1470;
    for (const im of imgs) { if (x - 36 < 720) break; c.drawImage(im, x - 36, 574, 38, 38); x -= 50; }
  }
  return cv.toBuffer('image/png');
}

// شارات العضو من بروفايل ديسكورد عبر الحساب المساعد (USER_TOKEN). null لو غير مربوط أو فشل
async function profileBadgeImgs(user) {
  if (!String(process.env.USER_TOKEN || '').trim() || user.bot) return null;
  try {
    const profile = await fetchProfile(user.id);
    if (!profile) return null;
    await enrichTiers(profile, user.id);
    return await collectProfileBadgeImages(user, profile);
  } catch (e) { console.warn('[card] badges:', e.message); return null; }
}

async function sendControlCard(i, userId) {
  const user = await i.client.users.fetch(userId, { force: true });
  const buffer = await renderControlCard(user, { badgeImgs: await profileBadgeImgs(user) });
  return i.editReply({ files: [new AttachmentBuilder(buffer, { name: 'profile_card.png' })], allowedMentions: { parse: [] } });
}
async function sendInfoCard(i, userId) {
  const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
  const user = await i.client.users.fetch(userId, { force: true });
  const mem = i.guild ? await i.guild.members.fetch(user.id).catch(() => null) : null;
  const buffer = await renderControlCard(user, { info: true, joinedTs: mem?.joinedTimestamp, badgeImgs: await profileBadgeImgs(user) });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ctl:ubtn:av:${user.id}`).setStyle(ButtonStyle.Secondary).setLabel('تحميل الأفتار'),
    new ButtonBuilder().setCustomId(`ctl:ubtn:ban:${user.id}`).setStyle(ButtonStyle.Secondary).setLabel('تحميل البنر').setDisabled(!user.banner),
  );
  return i.editReply({ files: [new AttachmentBuilder(buffer, { name: 'user_info.png' })], components: [row], allowedMentions: { parse: [] } });
}
async function sendServerCard(i, inv) {
  const g = inv.guild; const V = ['لا يوجد', 'منخفض', 'متوسط', 'عالي', 'الأعلى'];
  const created = Number((BigInt(g.id) >> 22n) + 1420070400000n);
  const lvl = (b) => (b >= 14 ? 3 : b >= 7 ? 2 : b >= 2 ? 1 : 0);
  const b = g.premiumSubscriptionCount ?? g.premium_subscription_count ?? 0;
  const SV = { name: g.name, icon: g.iconURL?.({ extension: 'png', size: 512, forceStatic: true }), banner: g.bannerURL?.({ extension: 'png', size: 1024, forceStatic: true }) || g.splashURL?.({ extension: 'png', size: 1024 }),
    created, members: inv.memberCount, online: inv.presenceCount, boosts: `${b} · LVL ${lvl(b)}`, verif: V[g.verificationLevel] ?? '—', tag: g.profile?.tag || g.tag || '—', id: g.id, link: `discord.gg/${inv.code}` };
  const buffer = await renderControlCard({ createdTimestamp: created }, { server: SV });
  return i.editReply({ files: [new AttachmentBuilder(buffer, { name: 'server_info.png' })], allowedMentions: { parse: [] } });
}
module.exports = { sendServerCard, renderControlCard, sendControlCard, sendInfoCard };
