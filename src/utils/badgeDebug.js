// تشخيص مؤقت: يرسل للأونر خاص كل شارات أي بروفايل ينقرأ (id + الوصف + الايقونة)
// عشان نعرف وش يرجّع ديسكورد فعلياً لشارات الساعات / الألعاب / البث / الهدايا.
const { AttachmentBuilder } = require('discord.js');

const OWNER_ID = process.env.BADGE_DEBUG_USER_ID || '1251047404636078112';
const COOLDOWN = 5 * 60 * 1000; // نفس الحساب ما ينرسل أكثر من مرة كل 5 دقايق
const last = new Map();
let client = null;

function init(c) { client = c; }

async function report(userId, source, data) {
  return; // الإرسال للأونر بالخاص معطّل
  if (!client || !OWNER_ID) return;
  const key = `${source}:${userId}`;
  if (Date.now() - (last.get(key) || 0) < COOLDOWN) return;
  last.set(key, Date.now());
  try {
    const badges = Array.isArray(data) ? data : (data?.badges ?? []);
    const extra = {};
    if (data && !Array.isArray(data)) {
      for (const k of Object.keys(data)) if (/badge/i.test(k) && k !== 'badges') extra[k] = data[k];
      for (const k of Object.keys(data.user || {})) if (/badge/i.test(k)) extra[`user.${k}`] = data.user[k];
    }
    const summary = badges.length
      ? badges.map((b, i) => `${i + 1}. ${b.id || '-'} | ${b.description || '-'}`).join('\n')
      : '(ما فيه شارات)';
    const content = `**تشخيص الشارات** (${source})\nالايدي: \`${userId}\`\nعدد الشارات: ${badges.length}\n\`\`\`\n${summary.slice(0, 1500)}\n\`\`\``;
    const file = new AttachmentBuilder(
      Buffer.from(JSON.stringify({ userId, source, badges, extra }, null, 2), 'utf8'),
      { name: `badges-${userId}.json` },
    );
    const owner = await client.users.fetch(OWNER_ID);
    await owner.send({ content, files: [file] });
  } catch (e) {
    console.warn('[badge-debug] ما قدرت أرسل خاص:', e.message);
  }
}

module.exports = { init, report };
