// Работа с датами в часовом поясе календаря (по умолчанию Europe/Moscow).

function parts(date, tz) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  return Object.fromEntries(f.formatToParts(date).map((p) => [p.type, p.value]));
}

/** Смещение часового пояса от UTC в минутах для указанного момента. */
export function tzOffsetMinutes(date, tz) {
  const p = parts(date, tz);
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return Math.round((asUTC - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** Момент (мс) наступления 00:00 даты ymd ('2026-12-15') в часовом поясе tz. */
export function zonedMidnight(ymd, tz) {
  const [y, m, d] = ymd.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const off1 = tzOffsetMinutes(new Date(guess), tz);
  let t = guess - off1 * 60000;
  const off2 = tzOffsetMinutes(new Date(t), tz);
  if (off2 !== off1) t = guess - off2 * 60000;
  return t;
}

export function todayInTz(tz, now = new Date()) {
  const p = parts(now, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

export function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function dayCount(start, end) {
  const a = Date.UTC(...start.split('-').map((v, i) => (i === 1 ? v - 1 : +v)));
  const b = Date.UTC(...end.split('-').map((v, i) => (i === 1 ? v - 1 : +v)));
  return Math.round((b - a) / 86400000) + 1;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(ymd) {
  const [, m, d] = ymd.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** Разбор ?now=2026-12-20 или ?now=2026-12-20T09:30 (время календаря) — для проверки. */
export function parseNow(s, tz) {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}):(\d{2}))?$/.exec(s || '');
  if (!m) return NaN;
  return zonedMidnight(m[1], tz) + (+(m[2] || 0)) * 3600000 + (+(m[3] || 0)) * 60000;
}
