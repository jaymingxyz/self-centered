// The monthly money picture: gross income flows out to taxes and paycheck
// deductions (leaving take-home pay), then to set expenses, everyday
// spending and savings. Whatever is left is unplanned.

export const KINDS = [
  {
    id: 'income',
    label: 'Income',
    one: 'income',
    hint: 'Salary, side work, rental income. Enter amounts before tax.',
    suggestions: ['Salary', 'Bonus', 'Side work', 'Rental income'],
  },
  {
    id: 'tax',
    label: 'Taxes',
    one: 'tax',
    hint: 'Income taxes, Social Security and Medicare. A percent of gross pay works well here.',
    suggestions: ['Federal income tax', 'State income tax', 'Social Security', 'Medicare'],
  },
  {
    id: 'pretax',
    label: 'Pre-tax deductions',
    one: 'deduction',
    hint: 'Taken out of your paycheck before tax: 401(k), HSA, health insurance.',
    suggestions: ['401(k)', 'HSA', 'Health insurance', 'Dental insurance'],
  },
  {
    id: 'fixed',
    label: 'Set expenses',
    one: 'expense',
    hint: 'The same each month: housing, utilities, insurance, phone, loan payments, subscriptions.',
    suggestions: ['Rent', 'Mortgage', 'Utilities', 'Internet', 'Phone', 'Car payment', 'Car insurance', 'Student loan', 'Subscriptions'],
  },
  {
    id: 'flexible',
    label: 'Everyday spending',
    one: 'spending budget',
    hint: 'What you plan to spend: groceries, gas, eating out, fun.',
    suggestions: ['Groceries', 'Gas', 'Eating out', 'Fun money', 'Shopping'],
  },
  {
    id: 'savings',
    label: 'Savings',
    one: 'savings',
    hint: 'Set aside from take-home pay: emergency fund, Roth IRA, brokerage.',
    suggestions: ['Emergency fund', 'Roth IRA', 'Brokerage', 'Vacation fund'],
  },
];

// `label` follows an amount ("$95 every two weeks"); `option` is the menu text.
export const FREQUENCIES = [
  { id: 'monthly', label: 'a month', option: 'Per month', factor: 1 },
  { id: 'biweekly', label: 'every two weeks', option: 'Every 2 weeks', factor: 26 / 12 },
  { id: 'semimonthly', label: 'twice a month', option: 'Twice a month', factor: 2 },
  { id: 'weekly', label: 'a week', option: 'Per week', factor: 52 / 12 },
  { id: 'quarterly', label: 'a quarter', option: 'Per quarter', factor: 1 / 3 },
  { id: 'yearly', label: 'a year', option: 'Per year', factor: 1 / 12 },
  { id: 'percent', label: '% of gross pay', option: 'Percent of gross pay', factor: null },
];

// Percent-of-gross only makes sense for things taken from the paycheck.
export const PERCENT_KINDS = ['tax', 'pretax'];

export function kindInfo(id) {
  return KINDS.find((k) => k.id === id);
}

export function monthlyAmount(line, gross) {
  if (line.frequency === 'percent') return Math.round((gross * line.amount) / 10000);
  const f = FREQUENCIES.find((x) => x.id === line.frequency) ?? FREQUENCIES[0];
  return Math.round(line.amount * f.factor);
}

export function incomeSummary(lines) {
  const gross = lines.filter((l) => l.kind === 'income').reduce((t, l) => t + monthlyAmount(l, 0), 0);
  const groups = {};
  for (const k of KINDS) groups[k.id] = { ...k, total: 0, lines: [] };
  for (const line of lines) {
    const monthly = monthlyAmount(line, gross);
    groups[line.kind].lines.push({ ...line, monthly });
    groups[line.kind].total += monthly;
  }
  for (const g of Object.values(groups)) g.lines.sort((a, b) => b.monthly - a.monthly || a.name.localeCompare(b.name));

  const t = (id) => groups[id].total;
  const net = gross - t('tax') - t('pretax');
  const spent = t('fixed') + t('flexible') + t('savings');
  const savedPretax = groups.pretax.lines.filter((l) => l.is_saving).reduce((s, l) => s + l.monthly, 0);
  return {
    groups,
    gross,
    taxes: t('tax'),
    pretax: t('pretax'),
    net,
    fixed: t('fixed'),
    flexible: t('flexible'),
    savings: t('savings'),
    leftover: net - spent,
    saved: savedPretax + t('savings'),
    savingRate: gross > 0 ? (savedPretax + t('savings')) / gross : null,
    hasLines: lines.length > 0,
  };
}

// The slices for the pie. Pre-tax splits gross income; post-tax splits
// take-home pay. When plans add up to more than the total, the slices
// share out the plans instead and `over` says by how much.
export function pieSlices(summary, view) {
  const ids = view === 'post' ? ['fixed', 'flexible', 'savings'] : ['tax', 'pretax', 'fixed', 'flexible', 'savings'];
  const total = view === 'post' ? summary.net : summary.gross;
  const slices = ids.map((id) => ({ id, label: summary.groups[id].label, value: summary.groups[id].total }));
  const planned = slices.reduce((t, s) => t + s.value, 0);
  const left = total - planned;
  if (left > 0) slices.push({ id: 'left', label: 'Left over', value: left });
  return {
    slices: slices.filter((s) => s.value > 0),
    total,
    base: Math.max(total, planned),
    over: left < 0 ? -left : 0,
  };
}
