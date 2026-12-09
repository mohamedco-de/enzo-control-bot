const path = require('path');
const { loadAsset, loadUrl } = require('./canvas');

const { diffMonthsDays } = require('./time');
const { computeTiers } = require('./tiers');
const { parseDate, effectiveNitroSince } = require('./discordApi');
const config = require('../../config');

const dir = (...p) => path.join('badges', ...p);

// شارات النشاط الجديدة (صورها في assets/badges/misc)
const AGE = ['seed', 'sprout', 'bud', 'sapling', 'blossom', 'redwood', 'sequoia', 'bristlecone', 'stromatolite', 'primordial']; // 1..10+ سنة
const MISC_GROUPS = {
  age: AGE,
  streaming: ['newcomer', 'fledgling', 'breakout', 'standout', 'trendsetter', 'headliner', 'star', 'sensation', 'visionary', 'phenomenon'],
  gameTime: ['casual', 'recreational', 'dedicated', 'committed', 'serious', 'devoted', 'seasoned', 'ironclad', 'unshakeable', 'eternal'],
  gameVariety: ['sampler', 'dabbler', 'enthusiast', 'ranger', 'explorer', 'adventurer', 'voyager', 'maverick', 'polymath', 'universalist'],
  gifting: ['patron', 'champion', 'luminary', 'icon', 'hero', 'legend'],
};
const MISC_SET = new Set(Object.values(MISC_GROUPS).flat());
// كلمات عامة ممكن تظهر بأي وصف شارة، ما نعتمد عليها لوحدها
const GENERIC = new Set(['star', 'icon', 'hero', 'legend', 'seed', 'bud', 'serious', 'casual', 'standout', 'explorer', 'ranger', 'champion', 'patron']);

// يحاول يعرف الشارة الجديدة من id أو وصف الشارة اللي يرجعها ديسكورد
// حدود كل مستوى (عدد ألعاب / ساعات / سنين / هدايا) لو الوصف فيه رقم بس
const THRESH = {
  gameVariety: [2, 5, 10, 15, 20, 30, 40, 60, 80, 100],
  gameTime: [1, 5, 20, 75, 150, 300, 500, 1000, 2000, 5000],
  streaming: [1, 5, 20, 75, 150, 300, 500, 1000, 2000, 5000],
  age: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  gifting: [1, 2, 3, 6, 10, 20],
};

// نوع الشارة من الـ id (غالباً يبدأ بـ games أو account/stream/gift)
function categoryOf(text) {
  if (/variet|divers|unique.?games?|different.?games?|games?.?(count|played)|games?_?explor/.test(text)) return 'gameVariety';
  if (/stream|broadcast|go.?live/.test(text)) return 'streaming';
  if (/account.?age|(^|[^a-z])age([^a-z]|$)/.test(text)) return 'age';
  if (/gift|generous|giving/.test(text)) return 'gifting';
  if (/games?[^a-z]*(time|hour|depth|play)|(time|hour|depth)[^a-z]*games?|playtime/.test(text)) return 'gameTime';
  return null;
}

// المستوى: من رقم مكتوب "Level 5" أو من القيمة (عدد الألعاب/الساعات) أو من آخر رقم في الـ id
function levelKey(cat, b) {
  const list = MISC_GROUPS[cat];
  const desc = String(b.description || '').replace(/,/g, '');
  const num = (desc.match(/\d+/) || [])[0];
  if (num !== undefined) {
    const n = Number(num);
    if (/level|tier|مستوى/i.test(desc)) return list[Math.min(Math.max(n, 1), list.length) - 1];
    let idx = -1;
    THRESH[cat].forEach((t, i) => { if (n >= t) idx = i; });
    if (idx >= 0) return list[idx];
  }
  const m = String(b.id || '').match(/(\d+)\s*$/);
  if (m) return list[Math.min(Math.max(Number(m[1]), 1), list.length) - 1];
  return null;
}

function matchMisc(b) {
  // endpoint الشارات الكامل يرجّع المستوى الحالي مباشرة (current_tier = اسم المستوى)
  if (b.current_tier && MISC_SET.has(String(b.current_tier).toLowerCase())) return String(b.current_tier).toLowerCase();
  const text = `${b.id || ''} ${b.description || ''}`.toLowerCase();
  if (/meadow|april_fools/.test(text)) return 'last-meadow';
  const words = text.split(/[^a-z]+/);
  // 1) نعرف النوع أول (ألعاب/بث/هدايا/عمر) ثم نبحث عن اسم المستوى داخل نفس النوع بس
  //    (يمنع الخلط: مثلاً "star" و"icon" و"hero" كلمات عامة)
  const cat = categoryOf(text);
  if (cat) {
    const named = words.find((t) => MISC_GROUPS[cat].includes(t));
    if (named) return named;
  }
  // 2) اسم المستوى مكتوب صراحة بدون نوع واضح (لكن بس الأسماء الفريدة، مو الكلمات العامة)
  if (!cat) for (const t of words) if (MISC_SET.has(t) && !GENERIC.has(t)) return t;
  // 3) نعرف النوع والمستوى من الرقم
  const key = cat ? levelKey(cat, b) : null;
  if (key) console.log(`[badges] ${b.id} (${b.description || '-'}) -> ${key}`);
  return key;
}

// أي شارة جديدة من نوع معيّن (للأوامر ساعات / لعب / بث) -> { key, idx, value, badge } أو null
function findLevelBadge(profile, cat) {
  const list = MISC_GROUPS[cat];
  let best = null;
  for (const b of profile?.badges ?? []) {
    const k = matchMisc(b);
    const idx = k ? list.indexOf(k) : -1;
    if (idx < 0) continue;
    // الرقم الموجود بالوصف (ساعات / ألعاب) لو فيه، بدون كلمة level
    const desc = String(b.info_label || b.description || '').replace(/,/g, '');
    const num = /level|tier|مستوى/i.test(desc) ? null : (desc.match(/\d+(\.\d+)?/) || [])[0];
    if (!best || idx > best.idx) best = { key: k, idx, value: num != null ? Number(num) : null, badge: b };
  }
  return best;
}

// شارة عمر الحساب تتحسب من تاريخ إنشاء الحساب (1 سنة = seed ... 10+ = primordial)
function accountAgeKey(user, now = new Date()) {
  if (!user?.createdAt || user.bot) return null; // البوتات ما لها بادج عمر الحساب
  const years = Math.floor(diffMonthsDays(user.createdAt, now).months / 12);
  return years >= 1 ? AGE[Math.min(years, 10) - 1] : null;
}

// id من API البروفايل -> ملف الشارة
const API_BADGES = {
  staff: 'staff',
  partner: 'partner',
  certified_moderator: 'certified-moderator',
  hypesquad: 'hypesquad-events',
  hypesquad_house_1: 'hypesquad-bravery',
  hypesquad_house_2: 'hypesquad-brilliance',
  hypesquad_house_3: 'hypesquad-balance',
  hypesquad_online_house_1: 'hypesquad-bravery',
  hypesquad_online_house_2: 'hypesquad-brilliance',
  hypesquad_online_house_3: 'hypesquad-balance',
  bug_hunter_level_1: 'bug-hunter-1',
  bug_hunter_level_2: 'bug-hunter-2',
  active_developer: 'active-developer',
  verified_developer: 'verified-developer',
  early_supporter: 'early-supporter',
  legacy_username: 'legacy-username',
  quest_completed: 'quest',
  orb_profile_badge: 'orb',
  bot_commands: 'bot-commands',
  automod: 'automod',
  premium_bot: 'premium-bot',
};

// أسماء الـ public flags في discord.js (احتياط لو ما فيه توكن حساب)
const FLAG_BADGES = {
  Staff: 'staff',
  Partner: 'partner',
  CertifiedModerator: 'certified-moderator',
  Hypesquad: 'hypesquad-events',
  HypeSquadOnlineHouse1: 'hypesquad-bravery',
  HypeSquadOnlineHouse2: 'hypesquad-brilliance',
  HypeSquadOnlineHouse3: 'hypesquad-balance',
  BugHunterLevel1: 'bug-hunter-1',
  BugHunterLevel2: 'bug-hunter-2',
  ActiveDeveloper: 'active-developer',
  VerifiedDeveloper: 'verified-developer',
  PremiumEarlySupporter: 'early-supporter',
};

function collectBadgeEntries(user, profile, now = new Date()) {
  const keys = []; // مفتاح عادي = assets/badges/profile ، و 'misc:اسم' = assets/badges/misc
  // الترتيب = نفس ترتيب ديسكورد (ترتيب الـ API). شارة النيترو والبوست تُحط بمكانها
  // لكن بصورة المستوى الحالي من جداولنا (nitro:المفتاح / boost:المفتاح)
  const NITRO_ID = /^(premium|premium_tenure_.*)$/;
  const BOOST_ID = /^guild_booster_lvl\d+$/;
  const nitroT = computeTiers(effectiveNitroSince(profile, now), config.nitroTiers, now);
  const boostT = computeTiers(parseDate(profile?.premium_guild_since), config.boostTiers, now);
  const nitroKey = nitroT.currentIdx >= 0 ? `nitro:${nitroT.states[nitroT.currentIdx].key}` : null;
  const boostKey = boostT.currentIdx >= 0 ? `boost:${boostT.states[boostT.currentIdx].key}` : null;
  let nitroPlaced = false, boostPlaced = false;
  const unmapped = [];
  const iconOf = {}; // مفتاح الشارة -> hash الأيقونة الحالية عند ديسكورد
  for (const b of profile?.badges ?? []) {
    if (NITRO_ID.test(b.id || '')) {
      if (!nitroPlaced && nitroKey) { keys.push(nitroKey); nitroPlaced = true; }
      continue;
    }
    if (BOOST_ID.test(b.id || '')) {
      if (!boostPlaced && boostKey) { keys.push(boostKey); boostPlaced = true; }
      continue;
    }
    let k = API_BADGES[b.id];
    if (!k) {
      const m = matchMisc(b);
      if (m) k = `misc:${m}`;
    }
    if (k) {
      keys.push(k);
      if (b.icon) iconOf[k] = b.icon;
    } else if (b.icon) {
      // شارة ما أعرفها: نستخدم أيقونتها مباشرة من ديسكورد
      keys.push(`cdn:${b.icon}`);
      unmapped.push(`${b.id} (${b.description || '-'}) [تُعرض من أيقونة ديسكورد]`);
    } else {
      unmapped.push(`${b.id} (${b.description || '-'})`);
    }
  }
  // لو الـ API ما فيه شارة نيترو/بوست بس المستخدم عنده اشتراك، نضيفها بالآخر
  if (!nitroPlaced && nitroKey) keys.push(nitroKey);
  // البوست: ما نضيفها لو ديسكورد ما رجّع شارتها (يعني الشخص مخفيها)
  // ندمج معها flags الحساب (احتياط لو الـ API ما رجّع شارة)
  // (فقط لو ما رجع لنا بروفايل من الـ API؛ لأن ديسكورد يرجّع بالـ API الشارات الي العضو يعرضها فعلاً)
  if (!profile?.badges) {
    // الهايب سكواد نستثنيها: الـ flags العامة ترجّعها حتى لو الشخص مخفيها من بروفايله
    const HIDDEABLE = new Set(['Hypesquad', 'HypeSquadOnlineHouse1', 'HypeSquadOnlineHouse2', 'HypeSquadOnlineHouse3']);
    for (const f of user.flags?.toArray?.() ?? []) if (FLAG_BADGES[f] && !HIDDEABLE.has(f)) keys.push(FLAG_BADGES[f]);
  }

  // عمر الحساب: لو ديسكورد ما رجّعه نحسبه من تاريخ الإنشاء (ديسكورد ما يرجّعه بالـ API)
  // لو رجع بروفايل من الـ API نعرض بس اللي الشخص عارضه فعلاً (الشارة المخفية ما نضيفها)
  if (!profile?.badges && !keys.some((k) => k.startsWith('misc:') && AGE.includes(k.slice(5)))) {
    const age = accountAgeKey(user, now);
    if (age) keys.push(`misc:${age}`);
  }
  if (unmapped.length) console.warn(`[badges] شارات ما لها صورة عندي (${user.id}): ${unmapped.join(', ')}`);

  // البوتات: نشيل أي بادج عمر حساب (حتى لو رجّعه ديسكورد)
  const finalKeys = user.bot ? keys.filter((k) => !(k.startsWith('misc:') && AGE.includes(k.slice(5)))) : keys;
  return { keys: [...new Set(finalKeys)], iconOf };
}

async function collectProfileBadgeImages(user, profile, now = new Date()) {
  const { keys, iconOf } = collectBadgeEntries(user, profile, now);
  // نفضّل أيقونة ديسكورد الحالية (دايماً محدّثة)، والملف المحلي احتياط
  const imgs = await Promise.all(keys.map(async (k) => {
    if (k.startsWith('nitro:')) return nitroIcon(k.slice(6));
    if (k.startsWith('boost:')) return boostIcon(k.slice(6));
    const isCdn = k.startsWith('cdn:');
    const hash = isCdn ? k.slice(4) : iconOf[k];
    // الأصول الأصلية (حزمة الشارات عالية الجودة) أولاً، وأيقونة ديسكورد احتياط
    let img = null;
    if (!isCdn) {
      img = k.startsWith('misc:')
        ? await loadAsset(dir('misc', `${k.slice(5)}.png`))
        : await loadAsset(dir('profile', `${k}.png`));
    }
    if (!img && hash) img = await loadUrl(`https://cdn.discordapp.com/badge-icons/${hash}.png`);
    if (!img) console.warn(`[badges] ما قدرت أحمّل صورة الشارة: ${k}`);
    return img;
  }));
  return imgs.filter(Boolean);
}

const nitroIcon = (key) => loadAsset(dir('nitro', `${key}.png`));
const boostIcon = (key) => loadAsset(dir('boost', `${key}.png`));
const miscIcon = (key) => loadAsset(dir('misc', `${key}.png`));

// شارة عمر الحساب كما رجّعها ديسكورد فقط (null لو ما رجّعها)
function discordAgeKey(user, profile) {
  if (user?.bot) return null;
  for (const b of profile?.badges ?? []) {
    const m = matchMisc(b);
    if (m && AGE.includes(m)) return m;
  }
  return null;
}

module.exports = { MISC_GROUPS, THRESH, findLevelBadge, collectBadgeEntries, collectProfileBadgeImages, nitroIcon, boostIcon, miscIcon, accountAgeKey, discordAgeKey };
