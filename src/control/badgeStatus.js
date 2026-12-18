// قائمة "الشارات" بلوحة Control: تعرض تقدم شارة (نيترو / بوست / بث / ساعات / ألعاب / عمر الحساب)
// تقرأ بروفايل العضو عن طريق الحساب المساعد (USER_TOKEN بملف .env)
const { MessageFlags } = require('discord.js');
const C = require('../utils/canvas');
const config = require('../../config');
const { build, ephemeral, errorMessage } = require('../tools/ui');
const { fetchProfile, enrichTiers, parseDate, effectiveNitroSince } = require('../utils/discordApi');
const { computeTiers } = require('../utils/tiers');
const { remainAr, fmtDate } = require('../utils/time');
const { MISC_GROUPS, findLevelBadge, nitroIcon, boostIcon, miscIcon } = require('../utils/badges');
const badgeCard = require('./badgeCard');

const AGE_TIERS = MISC_GROUPS.age.map((key, n) => ({ key, label: key.charAt(0).toUpperCase() + key.slice(1), months: 12 * (n + 1) }));

// الحساب المساعد جاهز؟
const linked = () => !!String(process.env.USER_TOKEN || '').trim();

const KINDS = {
  nitro: { title: 'Nitro Badge', tag: 'NITRO STATUS', color: '#b6ff3b', icon: nitroIcon },
  boost: { title: 'Boost Badge', tag: 'BOOST STATUS', color: '#ff6bf0', icon: boostIcon },
  age: { title: 'Account Age Badge', tag: 'ACCOUNT AGE', color: '#7c5cff', icon: miscIcon },
  stream: { title: 'Streaming Badge', tag: 'STREAMING', color: '#b06bff', icon: miscIcon, cat: 'streaming' },
  time: { title: 'Game Time Badge', tag: 'GAME TIME', color: '#3bd6ff', icon: miscIcon, cat: 'gameTime' },
  variety: { title: 'Game Variety Badge', tag: 'GAME VARIETY', color: '#ffb23b', icon: miscIcon, cat: 'gameVariety' },
};

// يرجّع حالة الشارة: { tiers:[{key,label,earned}], cur (index), line1, line2, progress 0..1 }
function stateFor(kind, user, profile, now = new Date()) {
  if (kind === 'nitro' || kind === 'boost' || kind === 'age') {
    const since = kind === 'nitro' ? effectiveNitroSince(profile, now)
      : kind === 'boost' ? parseDate(profile?.premium_guild_since)
        : (user.bot ? null : user.createdAt);
    const list = kind === 'nitro' ? config.nitroTiers : kind === 'boost' ? config.boostTiers : AGE_TIERS;
    const t = computeTiers(since, list, now);
    const tiers = t.states.map((s) => ({ key: s.key, label: s.label, earned: s.earned }));
    const noun = { nitro: 'النيترو', boost: 'البوست', age: 'الحساب' }[kind];
    if (!since) {
      const why = kind === 'age' ? (user.bot ? 'البوتات ما لها شارة عمر.' : 'ما قدرت أقرأ تاريخ إنشاء الحساب.') : `ما عندك اشتراك ${noun} فعّال.`;
      return { tiers, cur: -1, line1: why, line2: '', progress: 0 };
    }
    let progress = 1;
    if (t.next) {
      const from = t.currentIdx >= 0 ? require('../utils/time').addMonths(since, t.states[t.currentIdx].months) : since;
      progress = Math.min(1, Math.max(0, (now - from) / (t.target - from)));
    }
    return {
      tiers, cur: t.currentIdx,
      line1: `${noun} منذ ${fmtDate(since)}`,
      line2: t.next ? `المتبقي للمستوى التالي (${t.next.label}): ${remainAr(t.remain)}` : 'وصلت لأعلى مستوى 🎉',
      progress,
    };
  }
  // بث / ساعات / ألعاب: من الشارة اللي يرجّعها ديسكورد
  const def = config.levelBadges[KINDS[kind].cat];
  const best = findLevelBadge(profile, KINDS[kind].cat);
  const cur = best ? best.idx : -1;
  const tiers = def.tiers.map((s, n) => ({ key: s.key, label: s.label, earned: n <= cur }));
  if (!best) return { tiers, cur, line1: 'ما عندك شارة بهذا القسم أو أنها مخفية من بروفايلك.', line2: `أول مستوى: ${def.tiers[0].label} (${def.tiers[0].min} ${def.unit})`, progress: 0 };
  const next = def.tiers[cur + 1];
  const have = best.value;
  let progress = 1;
  if (next && have != null) {
    const base = def.tiers[cur].min;
    progress = Math.min(1, Math.max(0, (have - base) / (next.min - base)));
  } else if (next) progress = 0;
  return {
    tiers, cur,
    line1: `مستواك الحالي: ${def.tiers[cur].label}${have != null ? ` (${have.toLocaleString('en-US')} ${def.unit})` : ''}`,
    line2: next ? `المستوى التالي (${next.label}) عند ${next.min.toLocaleString('en-US')} ${def.unit}${have != null ? ` — باقي ${Math.max(0, next.min - have).toLocaleString('en-US')}` : ''}` : 'وصلت لأعلى مستوى 🎉',
    progress,
  };
}

async function render(kind, st) {
  const K = KINDS[kind];
  const W = 1200; const H = 420;
  const cv = C.createCanvas(W, H); const c = cv.getContext('2d');
  const bg = c.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1b1b1b'); bg.addColorStop(1, '#0f0f0f');
  C.rr(c, 0, 0, W, H, 40); c.fillStyle = bg; c.fill();

  // الشارة الكبيرة (الحالية، أو الأولى مقفّلة لو ما فيه)
  const bigIdx = st.cur >= 0 ? st.cur : 0;
  const bigImg = await K.icon(st.tiers[bigIdx].key);
  const cx = 190; const cy = 170;
  c.beginPath(); c.arc(cx, cy, 120, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,0.05)'; c.fill();
  if (bigImg) {
    if (st.cur >= 0) C.contain(c, bigImg, cx, cy, 190);
    else c.drawImage(C.lockedImage(bigImg, 190), cx - 95, cy - 95);
  }
  const curLabel = st.cur >= 0 ? st.tiers[st.cur].label : 'Locked';
  C.text(c, curLabel, cx, 345, { size: 34, weight: 'bold', color: K.color, align: 'center' });

  // العنوان والتفاصيل
  const R = W - 60;
  C.text(c, K.title, R, 80, { size: 44, weight: 'bold', align: 'right' });
  C.text(c, K.tag, R, 118, { size: 20, color: '#e8e8e8', align: 'right' });
  C.fitText(c, st.line1, R, 180, 760, { size: 28, color: '#e6e6e6', align: 'right' });
  C.fitText(c, st.line2, R, 224, 760, { size: 26, color: '#8f8f8f', align: 'right' });

  // شريط التقدم
  const bx = 380; const bw = R - bx; const by = 258;
  C.rr(c, bx, by, bw, 18, 9); c.fillStyle = 'rgba(255,255,255,0.08)'; c.fill();
  if (st.progress > 0) { C.rr(c, R - bw * st.progress, by, Math.max(18, bw * st.progress), 18, 9); c.fillStyle = K.color; c.fill(); }

  // صفّ كل المستويات
  const n = st.tiers.length; const slot = bw / n; const sz = Math.min(58, slot - 10);
  for (let k = 0; k < n; k += 1) {
    const x = R - slot * (k + 0.5);
    const img = await K.icon(st.tiers[k].key);
    if (!img) continue;
    if (st.tiers[k].earned) C.contain(c, img, x, 340, sz);
    else c.drawImage(C.lockedImage(img, sz), x - sz / 2, 340 - sz / 2);
  }
  return cv.toBuffer('image/png');
}

const lastUse = new Map();
const COOLDOWN = 20 * 1000; // نفس الشخص ما يطلب أكثر من مرة كل ٢٠ ثانية

// نقطة الدخول من قائمة الشارات
async function run(i, kind) {
  const K = KINDS[kind];
  if (!K) return i.reply(ephemeral(errorMessage('خيار غير معروف.')));
  if (!linked()) {
    return i.reply({ content: 'هذي الشارة تحتاج ربط حساب مساعد، ما تم ربطه بعد.', flags: MessageFlags.Ephemeral });
  }
  const wait = COOLDOWN - (Date.now() - (lastUse.get(i.user.id) || 0));
  if (wait > 0) return i.reply({ content: `استنى ${Math.ceil(wait / 1000)} ثانية وجرّب.`, flags: MessageFlags.Ephemeral });
  lastUse.set(i.user.id, Date.now());
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const user = await i.client.users.fetch(i.user.id, { force: true });
  const needsProfile = kind !== 'age';
  let profile = null;
  if (needsProfile) {
    profile = await fetchProfile(user.id);
    if (!profile) {
      return i.editReply(ephemeral(errorMessage('ما قدرت أقرأ بروفايلك بالحساب المساعد. تأكد إن USER_TOKEN صحيح وإن الحساب شغال.')));
    }
    profile = await enrichTiers(profile, user.id);
  }
  const st = stateFor(kind, user, profile);
  const NONE = {
    stream: 'ما لقيت شارة البث في بروفايلك.\nيا إنك ما وصلت لأول مستوى، أو الشارة مخفية من خصوصية حسابك.',
    nitro: 'ما عندك اشتراك نيترو نشط.',
    boost: 'ما عندك أي بوست نشط حالياً.',
    variety: 'ما لقيت شارة تنوع الألعاب في بروفايلك.\nيا إنك ما وصلت لأول مستوى، أو الشارة مخفية من خصوصية حسابك.',
    time: 'ما لقيت شارة وقت اللعب في بروفايلك.\nيا إنك ما وصلت لأول مستوى، أو الشارة مخفية من خصوصية حسابك.',
  };
  // ما في رد نصي: كل الشارات ترجع بطاقة صورة، والمقفلة تظهر بقفل وسبب قصير
  const noneText = st.cur < 0 ? (NONE[kind] || st.line1 || '').split('\n')[0] : '';
  // شارة العمر: نفس بطاقة الأصل 1800x750
  if (kind === 'age') {
    const K = { title: 'شارة عمر الحساب', tag: 'ACCOUNT AGE BADGE TRACKER', color: '#BEE0A0' };
    const buffer = await badgeCard.render('age', user, st, { kind: K });
    return i.editReply(ephemeral(build([{ image: { buffer, name: 'age-status.png' } }])));
  }
  // باقي الشارات: بطاقة صورة مثل شارة عمر الحساب (بدل الرد النصي)
  const CARDS = {
    nitro: { title: 'شارة النيترو', tag: 'NITRO BADGE TRACKER', color: '#b6ff3b', folder: 'nitro' },
    boost: { title: 'شارة البوست', tag: 'BOOST BADGE TRACKER', color: '#ff6bf0', folder: 'boost' },
    stream: { title: 'شارة البث', tag: 'STREAMING BADGE TRACKER', color: '#b06bff', folder: 'misc' },
    time: { title: 'شارة وقت اللعب', tag: 'GAME TIME BADGE TRACKER', color: '#3bd6ff', folder: 'misc' },
    variety: { title: 'شارة تنوع الألعاب', tag: 'GAME VARIETY BADGE TRACKER', color: '#ffb23b', folder: 'misc' },
  };
  const card = CARDS[kind];
  const buffer = await badgeCard.render(kind, user, st, { kind: { ...card, noneText }, folder: card.folder });
  return i.editReply(ephemeral(build([{ image: { buffer, name: `${kind}-status.png` } }])));
}

module.exports = { run, linked, stateFor, render };
