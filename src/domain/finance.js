import { addMonths, fromMonthIndex, monthEnd, monthIndex, monthKey } from '../lib/dates.js';

export const ASSET_CATEGORIES = [
  { id: 'cash', label: 'Cash' },
  { id: 'investments', label: 'Investments' },
  { id: 'property', label: 'Property' },
  { id: 'other', label: 'Other assets' },
];

export function categoryLabel(id) {
  return ASSET_CATEGORIES.find((c) => c.id === id)?.label ?? 'Other assets';
}

// Latest entry in a date-sorted history on or before `date`.
function latestOn(history, date) {
  let found = null;
  for (const entry of history) {
    if (entry.as_of > date) break;
    found = entry;
  }
  return found;
}

// Net worth at the end of each month from the first recorded balance up to
// today. Each account counts at its most recent balance on or before the
// cutoff, so a month with no update carries the previous figure forward.
export function netWorthSeries(accounts, balances, today) {
  if (!balances.length) return [];
  const kinds = new Map(accounts.map((a) => [a.id, a.kind]));
  const first = monthIndex(monthKey(balances[0].as_of));
  const last = monthIndex(monthKey(today));
  if (first > last) return [];
  const latest = new Map();
  const series = [];
  let i = 0;
  for (let k = first; k <= last; k++) {
    const key = fromMonthIndex(k);
    const cutoff = k === last ? today : monthEnd(key);
    while (i < balances.length && balances[i].as_of <= cutoff) {
      latest.set(balances[i].account_id, balances[i].amount);
      i++;
    }
    let assets = 0;
    let liabilities = 0;
    for (const [id, amount] of latest) {
      if (kinds.get(id) === 'liability') liabilities += amount;
      else assets += amount;
    }
    series.push({ month: key, date: cutoff, assets, liabilities, net: assets - liabilities });
  }
  return series;
}

export function financeSnapshot(db, today) {
  const accounts = db.prepare('SELECT * FROM accounts ORDER BY id').all();
  const balances = db.prepare('SELECT id, account_id, as_of, amount FROM balances ORDER BY as_of, id').all();
  const prevMonthEnd = monthEnd(addMonths(monthKey(today), -1));

  const byId = new Map();
  for (const account of accounts) byId.set(account.id, { ...account, history: [] });
  for (const b of balances) byId.get(b.account_id)?.history.push(b);

  for (const a of byId.values()) {
    const now = latestOn(a.history, today);
    const prev = latestOn(a.history, prevMonthEnd);
    a.balance = now ? now.amount : 0;
    a.balanceDate = now ? now.as_of : null;
    a.monthChange = now && prev ? now.amount - prev.amount : null;
  }

  const list = [...byId.values()];
  const open = list.filter((a) => !a.closed);
  const byBalance = (x, y) => y.balance - x.balance || x.name.localeCompare(y.name);
  const assets = open.filter((a) => a.kind === 'asset').sort(byBalance);
  const liabilities = open.filter((a) => a.kind === 'liability').sort(byBalance);
  const sum = (xs) => xs.reduce((t, a) => t + a.balance, 0);

  const groups = ASSET_CATEGORIES.map((c) => {
    const items = assets.filter((a) => (ASSET_CATEGORIES.some((k) => k.id === a.category) ? a.category : 'other') === c.id);
    return { ...c, accounts: items, total: sum(items) };
  }).filter((g) => g.accounts.length);

  const own = sum(assets);
  const owe = sum(liabilities);
  const series = netWorthSeries(list, balances, today);

  const dates = open.map((a) => a.balanceDate).filter(Boolean).sort();
  const asOf = dates.length ? dates[dates.length - 1] : null;

  return {
    accounts: list,
    byId,
    assets,
    liabilities,
    closed: list.filter((a) => a.closed),
    groups,
    totals: {
      own,
      owe,
      net: own - owe,
      cash: sum(assets.filter((a) => a.category === 'cash')),
      ownChange: sumChange(assets),
      oweChange: sumChange(liabilities),
    },
    series,
    asOf,
    nextUpdate: asOf ? `${addMonths(monthKey(asOf), 1)}-01` : null,
    changes: netWorthChanges(series, today),
    hasData: balances.length > 0,
  };
}

function sumChange(accounts) {
  const known = accounts.filter((a) => a.monthChange !== null);
  return known.length ? known.reduce((t, a) => t + a.monthChange, 0) : null;
}

function netWorthChanges(series, today) {
  if (series.length < 2) return { month: null, year: null };
  const now = series[series.length - 1];
  const prev = series[series.length - 2];
  const lastYearEnd = `${Number(today.slice(0, 4)) - 1}-12`;
  const yearBase = series.find((p) => p.month === lastYearEnd);
  const base = yearBase ?? series[0];
  return {
    month: { amount: now.net - prev.net },
    year: {
      amount: now.net - base.net,
      pct: base.net !== 0 ? (now.net - base.net) / Math.abs(base.net) : null,
      since: yearBase ? null : base.month,
    },
  };
}
