import { transaction } from './db.js';
import { dueDate, occursIn } from './domain/checklists.js';
import { financeSnapshot } from './domain/finance.js';
import { addDays, addMonths, fromMonthIndex, monthIndex, monthKey } from './lib/dates.js';

// Realistic sample data so the dashboard can be explored before entering
// anything real. Every date is relative to `today`, so the sample looks
// current whenever it's loaded.

const $ = (dollars) => Math.round(dollars * 100);

// [name, note, kind, category, value 12 months ago, value now, wobble]
const ACCOUNTS = [
  ['Checking', 'Everyday spending', 'asset', 'cash', 6200, 6420, 900],
  ['High-yield savings', 'Emergency fund', 'asset', 'cash', 6000, 24000, 0],
  ['Brokerage', 'Index funds', 'asset', 'investments', 57200, 68350, 2400],
  ['401(k)', 'Retirement', 'asset', 'investments', 94100, 112900, 2800],
  ['Roth IRA', 'Retirement', 'asset', 'investments', 35900, 41280, 900],
  ['HSA', 'Health savings', 'asset', 'investments', 7400, 9150, 150],
  ['Home', 'Estimated value', 'asset', 'property', 370000, 380000, 0],
  ['Car', 'Estimated value', 'asset', 'property', 25600, 17500, 0],
  ['Mortgage', 'Home', 'liability', 'debt', 275800, 268400, 0],
  ['Student loan', 'Fixed payment', 'liability', 'debt', 14900, 12760, 0],
  ['Car loan', 'Auto loan', 'liability', 'debt', 13800, 8900, 0],
  ['Credit card', 'Paid in full each month', 'liability', 'debt', 1100, 1340, 450],
];

// [title, category, every_months, anchor_month, due_day]
const ITEMS = [
  ['Update account balances', 'Money', 1, 1, 1],
  ['Review spending against the budget', 'Money', 1, 1, 3],
  ['Move $1,500 to the emergency fund', 'Money', 1, 1, 5],
  ['Back up the server and test a restore', 'Home and car', 1, 1, 20],
  ['Pay the credit card statement', 'Money', 1, 1, 22],
  ['Cancel unused subscriptions', 'Money', 1, 1, null],
  ['Annual physical', 'Wellness', 12, 3, 15],
  ['Dentist cleaning', 'Wellness', 6, 5, 24],
  ['Eye exam', 'Wellness', 12, 9, 15],
  ['Flu shot', 'Wellness', 12, 10, 15],
  ['Skin check', 'Wellness', 12, 12, 10],
  ['File taxes', 'Money', 12, 4, 15],
  ['Rebalance investments', 'Money', 6, 6, 15],
  ['Check credit report', 'Money', 12, 7, 1],
  ['Benefits open enrollment', 'Money', 12, 11, 20],
  ['Review insurance coverage', 'Money', 12, 12, 15],
  ['Replace the HVAC filter', 'Home and car', 3, 2, null],
  ['Smoke detector batteries', 'Home and car', 6, 3, null],
  ['Clean the gutters', 'Home and car', 6, 5, null],
  ['Car registration', 'Home and car', 12, 6, 30],
  ['Furnace service', 'Home and car', 12, 10, 15],
];

function monthDate(today, monthsFromNow, day) {
  const key = addMonths(monthKey(today), monthsFromNow);
  return `${key}-${String(day).padStart(2, '0')}`;
}

export function loadSampleData(db, today) {
  const year = Number(today.slice(0, 4));
  const current = monthKey(today);

  transaction(db, () => {
    // Accounts with a balance on the 1st of each of the last 13 months.
    const insertAccount = db.prepare('INSERT INTO accounts (name, note, kind, category) VALUES (?, ?, ?, ?)');
    const insertBalance = db.prepare('INSERT INTO balances (account_id, as_of, amount) VALUES (?, ?, ?)');
    const ids = {};
    for (const [name, note, kind, category, from, to, wobble] of ACCOUNTS) {
      const id = Number(insertAccount.run(name, note, kind, category).lastInsertRowid);
      ids[name] = id;
      for (let k = -12; k <= 0; k++) {
        const t = (k + 12) / 12;
        const noise = k === 0 ? 0 : Math.sin((k + 12) * 1.7 + name.length) * wobble;
        const dip = category === 'investments' && (k === -8 || k === -3) ? -wobble * 1.5 : 0;
        insertBalance.run(id, `${addMonths(current, k)}-01`, $(from + (to - from) * t + noise + dip));
      }
    }

    // Goals: the net worth goal starts from last December's figure.
    const snapshot = financeSnapshot(db, today);
    const lastDec = snapshot.series.find((p) => p.month === `${year - 1}-12`) ?? snapshot.series[0];
    const insertGoal = db.prepare(
      `INSERT INTO goals (title, area, start_date, target_date, measure, source, account_id, start_value, target_value, current_value, unit, notes, done_on)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const goals = [
      ['Clear the credit card balance', 'Money', `${year - 1}-02-01`, `${year - 1}-11-30`, 'money', 'manual', null, $(4200), 0, 0, '', '', `${year - 1}-11-18`],
      ['Emergency fund to $30k', 'Money', monthDate(today, -16, 1), monthDate(today, 4, 28), 'money', 'account', ids['High-yield savings'], 0, $(30000), 0, '', 'Six months of expenses.', null],
      ['Pay off the car loan', 'Money', `${year}-01-01`, `${year + 1}-08-31`, 'money', 'account', ids['Car loan'], $(13500), 0, 0, '', '', null],
      ['Net worth of $500k', 'Money', `${year}-01-01`, `${year + 3}-12-31`, 'money', 'networth', null, lastDec.net, $(500000), 0, '', '', null],
      ['Kitchen remodel fund', 'Home', `${year}-09-01`, `${year + 2}-06-30`, 'money', 'manual', null, 0, $(18000), $(2460), '', '', null],
      ['Replace the roof', 'Home', `${year + 3}-03-01`, `${year + 4}-09-30`, 'none', 'manual', null, 0, 0, 0, '', 'Get three quotes the year before.', null],
      ['Run a 10K', 'Wellness', `${year}-03-01`, `${year}-06-13`, 'none', 'manual', null, 0, 0, 0, '', '', `${year}-06-13`],
      ['Run a half marathon', 'Wellness', addDays(today, -45), addDays(today, 143), 'count', 'manual', null, 0, $(28), $(6), 'training weeks', '', null],
      ['Finish the PM certification', 'Work', `${year}-02-01`, `${year + 1}-09-30`, 'count', 'manual', null, 0, $(5), $(3), 'courses', '', null],
      ['Two weeks in Japan', 'Life', `${year}-06-01`, `${year + 1}-10-15`, 'money', 'manual', null, 0, $(8000), $(2800), '', '', null],
      ['Three-month sabbatical', 'Life', `${year + 3}-01-01`, `${year + 4}-06-30`, 'none', 'manual', null, 0, 0, 0, '', '', null],
    ];
    for (const g of goals) {
      const [title, area, start, target, ...rest] = g;
      // Keep the sample sensible if today falls in an unusual spot.
      const fixedTarget = target <= start ? addDays(start, 120) : target;
      insertGoal.run(title, area, start, fixedTarget, ...rest);
    }

    // A year of health readings with gentle trends and day-to-day noise.
    const insertMetric = db.prepare(
      'INSERT INTO health_metrics (name, unit, kind, label1, label2, better, decimals, target_low, target_high) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const insertReading = db.prepare('INSERT INTO health_entries (metric_id, measured_on, value, value2, note) VALUES (?, ?, ?, ?, ?)');
    // Two out-of-step waves read as noise rather than a pattern.
    const wobble = (i, seed, amount) => (Math.sin(i * 1.3 + seed) * 0.6 + Math.sin(i * 3.7 + seed * 2.1) * 0.4) * amount;
    const toHundredths = (n, decimals) => Math.round(n * 10 ** decimals) * 10 ** (2 - decimals);
    const series = (metricId, { steps, every, from, to, noise, decimals, notes = {} }) => {
      for (let k = steps; k >= 0; k--) {
        const t = (steps - k) / steps;
        const v = from + (to - from) * t + (k ? wobble(k, metricId, noise) : 0);
        insertReading.run(metricId, addDays(today, -every * k), toHundredths(v, decimals), null, notes[k] ?? '');
      }
    };
    const weight = Number(insertMetric.run('Weight', 'lb', 'single', '', '', 'lower', 1, null, null).lastInsertRowid);
    series(weight, { steps: 52, every: 7, from: 188, to: 176.4, noise: 0.7, decimals: 1 });
    const heart = Number(insertMetric.run('Resting heart rate', 'bpm', 'single', '', '', 'lower', 0, null, $(60)).lastInsertRowid);
    series(heart, { steps: 26, every: 14, from: 66, to: 58, noise: 1.2, decimals: 0 });
    const sleep = Number(insertMetric.run('Sleep', 'hours', 'single', '', '', 'higher', 1, $(7), $(9)).lastInsertRowid);
    series(sleep, { steps: 52, every: 7, from: 6.6, to: 7.3, noise: 0.25, decimals: 1 });
    const pressure = Number(
      insertMetric.run('Blood pressure', 'mmHg', 'pair', 'Systolic', 'Diastolic', 'lower', 0, null, $(120)).lastInsertRowid,
    );
    for (let k = 12; k >= 0; k--) {
      const t = (12 - k) / 12;
      insertReading.run(
        pressure,
        addDays(today, -30 * k - 3),
        $(Math.round(128 - 10 * t + (k ? wobble(k, 3, 2) : 0))),
        $(Math.round(84 - 7 * t + (k ? wobble(k, 5, 1.5) : 0))),
        k === 8 ? 'At the annual physical' : '',
      );
    }

    // A typical month: $126k salary paid every two weeks, the usual taxes and
    // deductions, and plans that leave a little unassigned.
    const insertLine = db.prepare('INSERT INTO budget_lines (kind, name, amount, frequency, is_saving, note) VALUES (?, ?, ?, ?, ?, ?)');
    const lines = [
      ['income', 'Salary', $(126000), 'yearly', 0, 'Paid every other Friday'],
      ['income', 'Side work', $(400), 'monthly', 0, 'Design freelancing'],
      ['tax', 'Federal income tax', $(12), 'percent', 0, ''],
      ['tax', 'State income tax', $(4), 'percent', 0, ''],
      ['tax', 'Social Security', $(6.2), 'percent', 0, ''],
      ['tax', 'Medicare', $(1.45), 'percent', 0, ''],
      ['pretax', '401(k)', $(6), 'percent', 1, 'Employer matches 3%'],
      ['pretax', 'HSA', $(150), 'monthly', 1, ''],
      ['pretax', 'Health insurance', $(95), 'biweekly', 0, ''],
      ['fixed', 'Mortgage', $(2150), 'monthly', 0, 'Due on the 1st'],
      ['fixed', 'Car loan', $(410), 'monthly', 0, ''],
      ['fixed', 'Student loan', $(180), 'monthly', 0, ''],
      ['fixed', 'Utilities', $(210), 'monthly', 0, 'Electric, gas, water'],
      ['fixed', 'Internet', $(70), 'monthly', 0, ''],
      ['fixed', 'Phone', $(85), 'monthly', 0, ''],
      ['fixed', 'Car insurance', $(1140), 'yearly', 0, ''],
      ['fixed', 'Home insurance', $(1500), 'yearly', 0, ''],
      ['fixed', 'Subscriptions', $(45), 'monthly', 0, ''],
      ['flexible', 'Groceries', $(650), 'monthly', 0, ''],
      ['flexible', 'Gas', $(160), 'monthly', 0, ''],
      ['flexible', 'Eating out', $(200), 'monthly', 0, ''],
      ['flexible', 'Fun money', $(200), 'monthly', 0, ''],
      ['savings', 'Emergency fund', $(1500), 'monthly', 0, 'Auto-transfer on the 5th'],
      ['savings', 'Roth IRA', $(7000), 'yearly', 0, ''],
      ['savings', 'Japan trip fund', $(300), 'monthly', 0, ''],
    ];
    for (const l of lines) insertLine.run(...l);

    // Recurring items tracked since January last year. Everything that has
    // come due is done, except the latest eye exam, which is left overdue.
    const insertItem = db.prepare(
      'INSERT INTO checklist_items (title, category, every_months, anchor_month, due_day, notes, starts_on) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const insertDone = db.prepare('INSERT INTO checklist_done (item_id, period, done_on) VALUES (?, ?, ?)');
    const startKey = `${year - 1}-01`;
    for (const [title, category, every, anchor, day] of ITEMS) {
      const item = { every_months: every, anchor_month: anchor, due_day: day };
      item.id = Number(insertItem.run(title, category, every, anchor, day, '', startKey).lastInsertRowid);
      const periods = [];
      for (let k = monthIndex(startKey); k <= monthIndex(current); k++) {
        const period = fromMonthIndex(k);
        if (occursIn(item, period) && dueDate(item, period) <= today) periods.push(period);
      }
      const skip = title === 'Eye exam' ? periods[periods.length - 1] : null;
      for (const period of periods) {
        if (period === skip) continue;
        const early = addDays(dueDate(item, period), -((period.charCodeAt(6) + title.length) % 4));
        insertDone.run(item.id, period, early < `${period}-01` ? `${period}-01` : early);
      }
    }
  });
}
