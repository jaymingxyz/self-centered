// Calendar dates are plain 'YYYY-MM-DD' strings and months are 'YYYY-MM'
// keys. Arithmetic happens on UTC day numbers so time zones and DST never
// shift a date. "Today" uses the server's local time (set TZ in Docker).

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_MS = 86400000;

const pad = (n) => String(n).padStart(2, '0');

export function iso(y, m, d) {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function today() {
  const now = new Date();
  return iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function parse(date) {
  const [y, m, d] = date.split('-').map(Number);
  return { y, m, d };
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const { y, m, d } = parse(value);
  return y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function dayNumber(date) {
  const { y, m, d } = parse(date);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function fromDayNumber(n) {
  const dt = new Date(n * DAY_MS);
  return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(date, n) {
  return fromDayNumber(dayNumber(date) + n);
}

export function daysBetween(from, to) {
  return dayNumber(to) - dayNumber(from);
}

export function monthKey(date) {
  return date.slice(0, 7);
}

export function monthIndex(key) {
  const [y, m] = key.split('-').map(Number);
  return y * 12 + (m - 1);
}

export function fromMonthIndex(index) {
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

export function addMonths(key, n) {
  return fromMonthIndex(monthIndex(key) + n);
}

export function monthStart(key) {
  return `${key}-01`;
}

export function monthEnd(key) {
  const [y, m] = key.split('-').map(Number);
  return iso(y, m, daysInMonth(y, m));
}

export function weekday(date) {
  const { y, m, d } = parse(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// 'short' Nov 16 · 'medium' Nov 16, 2026 · 'weekday' Fri, Nov 20 ·
// 'long' Monday, November 16, 2026 · 'month' Nov 2026 · 'monthLong' November 2026
export function fmtDate(date, style = 'medium') {
  if (!date) return '';
  const { y, m, d } = parse(date);
  switch (style) {
    case 'short':
      return `${MONTHS[m - 1]} ${d}`;
    case 'weekday':
      return `${WEEKDAYS[weekday(date)]}, ${MONTHS[m - 1]} ${d}`;
    case 'long':
      return `${WEEKDAYS_LONG[weekday(date)]}, ${MONTHS_LONG[m - 1]} ${d}, ${y}`;
    case 'month':
      return `${MONTHS[m - 1]} ${y}`;
    case 'monthLong':
      return `${MONTHS_LONG[m - 1]} ${y}`;
    default:
      return `${MONTHS[m - 1]} ${d}, ${y}`;
  }
}

export function fmtMonth(key, style = 'month') {
  return fmtDate(monthStart(key), style);
}

// "today", "tomorrow", "in 12 days", "in 9 months", "3 days ago"
export function relative(from, to) {
  const days = daysBetween(from, to);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  const abs = Math.abs(days);
  let text;
  if (abs < 60) text = `${abs} days`;
  else if (abs < 730) text = `${Math.round(abs / 30.44)} months`;
  else text = `${Math.round(abs / 365.25)} years`;
  return days > 0 ? `in ${text}` : `${text} ago`;
}
