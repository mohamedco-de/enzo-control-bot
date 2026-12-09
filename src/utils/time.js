const config = require('../../config');

function addMonths(d, m) {
  const r = new Date(d.getTime());
  const day = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + m);
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, last));
  return r;
}

function diffMonthsDays(from, to) {
  let m = 0;
  while (addMonths(from, m + 1) <= to) m++;
  const rest = Math.max(0, to - addMonths(from, m));
  const days = Math.floor(rest / 86400000);
  const hours = Math.floor((rest % 86400000) / 3600000);
  return { months: m, days, hours };
}

// التاريخ بتوقيت محلي (مو UTC) عشان ما يطلع اليوم غلط
function fmtDate(d) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timezone || 'Asia/Riyadh',
      year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function unit(n, one, two, few, many) {
  if (n === 1) return one;
  if (n === 2) return two;
  return n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;
}

const yearsAr = (n) => unit(n, 'سنة', 'سنتين', 'سنوات', 'سنة');
const monthsAr = (n) => unit(n, 'شهر', 'شهرين', 'أشهر', 'شهر');
const daysAr = (n) => unit(n, 'يوم', 'يومين', 'أيام', 'يوم');
const hoursAr = (n) => unit(n, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');

function agoAr(date, now = new Date()) {
  const { months, days } = diffMonthsDays(date, now);
  const years = Math.floor(months / 12);
  if (years >= 1) return `قبل ${yearsAr(years)}`;
  if (months >= 1) return `قبل ${monthsAr(months)}`;
  if (days >= 1) return `قبل ${daysAr(days)}`;
  return 'اليوم';
}

function remainAr({ months, days, hours = 0 }) {
  const years = Math.floor(months / 12);
  const mo = months % 12;
  const parts = [];
  if (years > 0) {
    parts.push(yearsAr(years));
    if (mo > 0) parts.push(monthsAr(mo));
  } else if (mo > 0) {
    parts.push(monthsAr(mo));
    if (days > 0) parts.push(daysAr(days));
  } else if (days > 0) {
    parts.push(daysAr(days));
    if (hours > 0 && days <= 2) parts.push(hoursAr(hours));
  } else if (hours > 0) {
    parts.push(hoursAr(hours));
  }
  return parts.length ? parts.join(' و ') : 'أقل من ساعة';
}

module.exports = { addMonths, diffMonthsDays, fmtDate, agoAr, remainAr };
