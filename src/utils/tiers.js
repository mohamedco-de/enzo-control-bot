const { addMonths, diffMonthsDays } = require('./time');

// since: Date | null
function computeTiers(since, tiers, now = new Date()) {
  const states = tiers.map((t) => ({
    ...t,
    earned: !!since && addMonths(since, t.months) <= now,
  }));
  const currentIdx = states.reduce((acc, t, i) => (t.earned ? i : acc), -1);
  const next = states[currentIdx + 1] || null;
  let remain = null, target = null;
  if (since && next) {
    target = addMonths(since, next.months);
    remain = diffMonthsDays(now, target);
  }
  return { states, currentIdx, next, remain, target };
}

module.exports = { computeTiers };
