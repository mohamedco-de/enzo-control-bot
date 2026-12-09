// قراءة بروفايل المستخدم (الشارات + premium_since + premium_guild_since)
// تحتاج توكن حساب شخص. النتيجة تتخزن 5 دقايق عشان ما ننحظر بالريت ليميت.
const { selfGet } = require('../selfClient');
const cache = new Map();
const TTL = 30 * 60 * 1000;
const cleanToken = () => String(process.env.USER_TOKEN || '').trim().replace(/^["']|["']$/g, '').replace(/^Bot\s+/i, '');

// ---------- حماية الحساب المساعد: طلب واحد كل ٢.٥ ثانية، وتوقف تلقائي لو ديسكورد رفض ----------
const GAP = 2500;
let chain = Promise.resolve();
let pausedUntil = 0;
let dead = false;
let loggedOk = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function userGet(pathname) {
  const run = async () => {
    const token = cleanToken();
    if (!token || dead || Date.now() < pausedUntil) return null;
    const res = await fetch(`https://discord.com/api/v9${pathname}`, { headers: { Authorization: token, 'User-Agent': 'Mozilla/5.0' } });
    if (res.ok && !loggedOk) { loggedOk = true; console.log('[user] الحساب المساعد شغال ✅'); }
    if (res.status === 401) { dead = true; console.warn('[user] التوكن مرفوض (401) ❌ وقفت استخدام الحساب المساعد لين تعيد التشغيل'); }
    if (res.status === 429) {
      const wait = Math.max(Number(res.headers.get('retry-after')) || 0, 1800);
      pausedUntil = Date.now() + wait * 1000;
      console.warn(`[user] ريت ليميت 429 ⚠️ وقفت الطلبات ${Math.round(wait / 60)} دقيقة`);
    }
    return res;
  };
  const p = chain.then(async () => { const r = await run(); await sleep(GAP); return r; });
  chain = p.catch(() => {});
  return p;
}
const privateUsers = new Set(); // يوزرات ديسكورد رفض يرجّع بروفايلهم آخر مرة
const isPrivateProfile = (userId) => privateUsers.has(userId);

async function fetchProfile(userId) {
  const token = cleanToken();
  if (!token) return null;

  const hit = cache.get(userId);
  if (hit && Date.now() - hit.t < TTL) return hit.data;

  try {
    const res = await userGet(`/users/${userId}/profile?with_mutual_guilds=false&with_mutual_friends=false`);
    if (!res) return hit?.data ?? null;
    if (res.status === 429) {
      console.warn('[profile] rate limited');
      return hit?.data ?? null;
    }
    if (!res.ok) {
      console.warn(`[profile] ${userId} -> HTTP ${res.status}`);
      // 403/404 = ديسكورد رفض يعطينا بروفايله (برايفت / محجوب)
      if (res.status === 403 || res.status === 404) privateUsers.add(userId);
      return null;
    }
    privateUsers.delete(userId);
    const data = await res.json();
    cache.set(userId, { t: Date.now(), data });
    return data;
  } catch (e) {
    console.warn('[profile] fetch failed:', e.message);
    return null;
  }
}

const parseDate = (v) => (v ? new Date(v) : null);

// تاريخ النيترو "الفعّال" لحساب المستوى، حسب شارة النيترو الي يرجّعها ديسكورد فعلاً:
// - premium_tenure_N_month  -> المستوى حسب N شهر
// - premium (بدون مدة)      -> نيترو عادي بدون شارة مدة = أول مستوى بس
// - ما فيه شارات            -> نرجع لتاريخ premium_since
function effectiveNitroSince(profile, now = new Date()) {
  const since = parseDate(profile?.premium_since);
  const ids = (profile?.badges || []).map((b) => String(b.id || ''));
  const tenure = ids.map((id) => id.match(/^premium_tenure_(\d+)_month/)).find(Boolean);
  const { addMonths, diffMonthsDays } = require('./time');
  if (tenure) {
    const n = Number(tenure[1]);
    // لو premium_since موجود ومتوافق مع الشارة (بين شارة n والشارة الي بعدها) نستخدمه عشان الوقت المتبقي يكون دقيق
    if (since && !isNaN(since)) {
      const tiers = require('../../config').nitroTiers || [];
      const nextMonths = tiers.map((t) => t.months).filter((m) => m > n).sort((a, b) => a - b)[0];
      const { months } = diffMonthsDays(since, now);
      if (months >= n && (nextMonths === undefined || months < nextMonths)) return since;
    }
    // احتياطي: ما فيه تاريخ أو ما يطابق الشارة -> نحسب من الشارة نفسها
    return new Date(addMonths(now, -n).getTime() - 24 * 3600 * 1000); // -يوم عشان ما يطيح بحد الشهر
  }
  // شارة premium عادية بدون شارة مدة = نيترو من أوربز/كويست/هدية/عرض، مو اشتراك مفعّل -> غير مفعّل (ما ينحسب)
  if (ids.includes('premium')) return null;
  return since;
}

// كل شارات المستخدم: GET /users/{id}/badges  (يرجّع [{id, description, icon, link}])
// لو الطلب فشل نرجع لشارات /profile احتياط. يرجّع null لو ما قدر يقرأ شي
const badgesCache = new Map();
async function fetchBadges(userId) {
  const token = cleanToken();
  if (!token) return null;
  const hit = badgesCache.get(userId);
  if (hit && Date.now() - hit.t < TTL) return hit.data;
  let list = null;
  try {
    const res = await userGet(`/users/${userId}/badges`);
    if (res?.ok) {
      const j = await res.json();
      list = Array.isArray(j) ? j : Array.isArray(j?.badges) ? j.badges : null;
    } else if (res) console.warn(`[badges] GET /users/${userId}/badges -> ${res.status}`);
  } catch (e) { console.warn('[badges] فشل الطلب:', e.message); }
  if (!list) list = (await fetchProfile(userId))?.badges ?? null; // احتياط
  if (list) badgesCache.set(userId, { t: Date.now(), data: list });
  return list;
}

// يدمج مستوى الشارات (current_tier + info_label) من /users/{id}/badges داخل شارات /profile (اللي ما فيها مستوى)
async function enrichTiers(profile, userId) {
  if (!profile?.badges?.length) return profile;
  const list = await fetchBadges(userId);
  if (!Array.isArray(list)) return profile;
  const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z]/g, '');
  for (const b of profile.badges) {
    if (b.current_tier) continue;
    const t = list.find((x) => x.current_tier && (norm(x.name) === norm(b.description) || norm(x.name) === norm(b.id)));
    if (t) { b.current_tier = t.current_tier; b.info_label = t.info_label; }
  }
  return profile;
}


// بدون أي طلب شبكة: بس يطبع إذا التوكن موجود. التأكد إنه شغال يطلع بالكونسول عند أول استخدام فعلي
function checkUserToken() {
  if (!cleanToken()) { console.log('[user] ما فيه USER_TOKEN بملف .env — الحساب المساعد غير مربوط'); return false; }
  console.log('[user] USER_TOKEN موجود — يتأكد إنه شغال عند أول استخدام');
  return true;
}


module.exports = { checkUserToken, enrichTiers, fetchBadges, fetchProfile, isPrivateProfile, parseDate, effectiveNitroSince };
