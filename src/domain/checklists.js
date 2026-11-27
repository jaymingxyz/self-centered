import { addDays, addMonths, daysInMonth, iso, monthKey } from '../lib/dates.js';

export const INTERVALS = [
  { months: 1, label: 'Every month' },
  { months: 2, label: 'Every 2 months' },
  { months: 3, label: 'Every 3 months' },
  { months: 4, label: 'Every 4 months' },
  { months: 6, label: 'Every 6 months' },
  { months: 12, label: 'Every year' },
];

export const CATEGORIES = ['Wellness', 'Money', 'Home and car', 'Personal'];

export function intervalLabel(months) {
  if (months === 1) return 'Monthly';
  if (months === 12) return 'Yearly';
  return `Every ${months} months`;
}

// Intervals all divide 12, so an item falls in the same months every year.
export function occursIn(item, period) {
  const m = Number(period.slice(5, 7));
  const n = item.every_months;
  return (((m - item.anchor_month) % n) + n) % n === 0;
}

export function dueDate(item, period) {
  const [y, m] = period.split('-').map(Number);
  const last = daysInMonth(y, m);
  return iso(y, m, Math.min(item.due_day ?? last, last));
}

function key(itemId, period) {
  return `${itemId}:${period}`;
}

// Only the most recent occurrence that has come due can be overdue; older
// misses are shown as missed so a lapsed monthly chore doesn't nag forever.
function findOverdue(item, today, done) {
  const current = monthKey(today);
  for (let back = 0; back <= 12; back++) {
    const period = addMonths(current, -back);
    if (period < item.starts_on) return null;
    if (!occursIn(item, period)) continue;
    if (dueDate(item, period) >= today) continue;
    return done.has(key(item.id, period)) ? null : period;
  }
  return null;
}

export function loadChecklist(db, today) {
  const items = db.prepare('SELECT * FROM checklist_items ORDER BY title COLLATE NOCASE').all();
  const done = new Map();
  const lastDone = new Map();
  for (const row of db.prepare('SELECT item_id, period, done_on FROM checklist_done').all()) {
    done.set(key(row.item_id, row.period), row.done_on);
    if (!(lastDone.get(row.item_id) >= row.done_on)) lastDone.set(row.item_id, row.done_on);
  }
  for (const item of items) {
    item.overdue = findOverdue(item, today, done);
    item.lastDone = lastDone.get(item.id) ?? null;
  }

  const state = (item, period) => {
    if (period < item.starts_on || !occursIn(item, period)) return 'none';
    if (done.has(key(item.id, period))) return 'done';
    if (dueDate(item, period) >= today) return 'upcoming';
    return period === item.overdue ? 'overdue' : 'missed';
  };
  const doneOn = (item, period) => done.get(key(item.id, period)) ?? null;

  return { items, state, doneOn, today };
}

function occurrence(list, item, period) {
  return { item, period, due: dueDate(item, period), state: list.state(item, period), doneOn: list.doneOn(item, period) };
}

// Everything on this month's list: monthly chores, the less frequent items
// that land this month, and overdue items carried over from earlier months.
export function thisMonth(list) {
  const period = monthKey(list.today);
  const active = list.items.filter((i) => i.starts_on <= period && occursIn(i, period));
  const byDue = (a, b) => a.due.localeCompare(b.due) || a.item.title.localeCompare(b.item.title);
  const monthly = active.filter((i) => i.every_months === 1).map((i) => occurrence(list, i, period)).sort(byDue);
  const others = active.filter((i) => i.every_months !== 1).map((i) => occurrence(list, i, period)).sort(byDue);
  const carried = list.items
    .filter((i) => i.overdue && i.overdue !== period)
    .map((i) => occurrence(list, i, i.overdue))
    .sort(byDue);
  const all = [...monthly, ...others];
  return {
    period,
    monthly,
    others,
    carried,
    total: all.length,
    doneCount: all.filter((o) => o.state === 'done').length,
  };
}

// The occurrence that needs attention next: the overdue one if there is
// one, otherwise the first open one from this month on.
export function nextDue(list, item) {
  if (item.overdue) return occurrence(list, item, item.overdue);
  const current = monthKey(list.today);
  for (let i = 0; i <= 24; i++) {
    const period = addMonths(current, i);
    if (period < item.starts_on || !occursIn(item, period)) continue;
    const o = occurrence(list, item, period);
    if (o.state === 'upcoming') return o;
  }
  return null;
}

export function overdueList(list) {
  return list.items
    .filter((i) => i.overdue)
    .map((i) => occurrence(list, i, i.overdue))
    .sort((a, b) => a.due.localeCompare(b.due));
}

// Open occurrences due within the next `days` days (today included).
export function dueSoon(list, days = 7) {
  const end = addDays(list.today, days - 1);
  const current = monthKey(list.today);
  const out = [];
  for (const item of list.items) {
    for (const period of [current, addMonths(current, 1)]) {
      if (period < item.starts_on || !occursIn(item, period)) continue;
      const o = occurrence(list, item, period);
      if (o.state === 'upcoming' && o.due <= end) out.push(o);
    }
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

// Progress on the less-than-monthly items for a calendar year, by category.
export function yearSummary(list, year) {
  const totals = { done: 0, overdue: 0, open: 0, missed: 0, total: 0 };
  const categories = new Map();
  for (const item of list.items) {
    if (item.every_months === 1) continue;
    for (let m = 1; m <= 12; m++) {
      const period = `${year}-${String(m).padStart(2, '0')}`;
      const s = list.state(item, period);
      if (s === 'none') continue;
      const cat = categories.get(item.category) ?? { name: item.category, done: 0, total: 0, overdue: 0 };
      cat.total++;
      totals.total++;
      if (s === 'done') {
        cat.done++;
        totals.done++;
      } else if (s === 'overdue') {
        cat.overdue++;
        totals.overdue++;
      } else if (s === 'missed') totals.missed++;
      else totals.open++;
      categories.set(item.category, cat);
    }
  }
  const order = (name) => {
    const i = CATEGORIES.indexOf(name);
    return i === -1 ? CATEGORIES.length : i;
  };
  return {
    ...totals,
    categories: [...categories.values()].sort((a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name)),
  };
}
