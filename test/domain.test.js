import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDatabase } from '../src/db.js';
import { dueDate, loadChecklist, occursIn, thisMonth, yearSummary } from '../src/domain/checklists.js';
import { netWorthSeries } from '../src/domain/finance.js';
import { evaluateGoal } from '../src/domain/goals.js';
import { changeTone, fmtReading, rangeStatus } from '../src/domain/health.js';
import { incomeSummary, pieSlices } from '../src/domain/income.js';
import { addMonths, fmtDate, relative } from '../src/lib/dates.js';
import { fmtMoney, parseAmount } from '../src/lib/money.js';

test('dates: month arithmetic and formatting', () => {
  assert.equal(addMonths('2026-11', 2), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(fmtDate('2026-11-20', 'weekday'), 'Fri, Nov 20');
  assert.equal(relative('2026-11-26', '2026-12-20'), 'in 24 days');
  assert.equal(relative('2026-11-26', '2027-04-10'), 'in 4 months');
  assert.equal(relative('2026-11-26', '2027-08-31'), 'in 9 months');
});

test('money: parsing and formatting', () => {
  assert.equal(parseAmount('$1,234.56'), 123456);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(fmtMoney(36820000, 'USD'), '$368,200');
});

test('checklists: recurrence months and due dates', () => {
  const dentist = { every_months: 6, anchor_month: 5, due_day: 24 };
  assert.ok(occursIn(dentist, '2026-05'));
  assert.ok(occursIn(dentist, '2026-11'));
  assert.ok(!occursIn(dentist, '2026-06'));
  const endOfMonth = { every_months: 1, anchor_month: 1, due_day: null };
  assert.equal(dueDate(endOfMonth, '2028-02'), '2028-02-29');
  assert.equal(dueDate({ ...endOfMonth, due_day: 31 }, '2026-04'), '2026-04-30');
});

test('checklists: only the latest missed occurrence is overdue', () => {
  const db = openDatabase(':memory:');
  db.prepare(
    "INSERT INTO checklist_items (title, category, every_months, anchor_month, due_day, starts_on) VALUES ('Eye exam', 'Health', 12, 9, 15, '2025-01')",
  ).run();
  const list = loadChecklist(db, '2026-11-26');
  const [item] = list.items;
  assert.equal(item.overdue, '2026-09');
  assert.equal(list.state(item, '2026-09'), 'overdue');
  assert.equal(list.state(item, '2025-09'), 'missed');
  assert.equal(list.state(item, '2026-10'), 'none');

  db.prepare("INSERT INTO checklist_done (item_id, period, done_on) VALUES (?, '2026-09', '2026-11-26')").run(item.id);
  const after = loadChecklist(db, '2026-11-26');
  assert.equal(after.items[0].overdue, null);
  assert.equal(yearSummary(after, 2026).done, 1);
});

test('checklists: this month lists monthly and less frequent items', () => {
  const db = openDatabase(':memory:');
  const add = db.prepare('INSERT INTO checklist_items (title, category, every_months, anchor_month, due_day, starts_on) VALUES (?, ?, ?, ?, ?, ?)');
  add.run('Pay the card', 'Money', 1, 1, 22, '2026-01');
  add.run('Dentist', 'Health', 6, 5, 24, '2026-01');
  add.run('Taxes', 'Money', 12, 4, 15, '2026-01');
  const month = thisMonth(loadChecklist(db, '2026-11-10'));
  assert.deepEqual(month.monthly.map((o) => o.item.title), ['Pay the card']);
  assert.deepEqual(month.others.map((o) => o.item.title), ['Dentist']);
  assert.equal(month.total, 2);
});

test('goals: pace compares progress with time elapsed', () => {
  const today = '2026-11-26';
  const base = { measure: 'money', source: 'manual', account_id: null, unit: '', done_on: null };
  const carLoan = evaluateGoal(
    { ...base, start_date: '2026-01-01', target_date: '2027-08-31', start_value: 1350000, target_value: 0, current_value: 890000 },
    { today },
  );
  assert.equal(Math.round(carLoan.progress * 100), 34);
  assert.equal(carLoan.pace, 'behind');
  assert.ok(carLoan.paydown);

  const linked = evaluateGoal(
    { ...base, source: 'account', account_id: 7, start_date: '2025-08-01', target_date: '2027-03-31', start_value: 0, target_value: 3000000, current_value: 0 },
    { today, balanceOf: (id) => (id === 7 ? 2400000 : null) },
  );
  assert.equal(linked.current, 2400000);
  assert.equal(linked.pace, 'onpace');

  const planned = evaluateGoal({ ...base, measure: 'none', start_date: '2029-01-01', target_date: '2030-06-30', start_value: 0, target_value: 0, current_value: 0 }, { today });
  assert.equal(planned.status, 'planned');
  assert.equal(planned.progress, null);

  const done = evaluateGoal({ ...base, start_date: '2026-01-01', target_date: '2026-06-01', start_value: 0, target_value: 100, current_value: 50, done_on: '2026-05-01' }, { today });
  assert.equal(done.pace, 'done');
});

test('health: readings, ranges and which way is better', () => {
  const pressure = { kind: 'pair', unit: 'mmHg', decimals: 0, better: 'lower', target_low: null, target_high: 12000 };
  assert.equal(fmtReading(pressure, { value: 11800, value2: 7700 }), '118/77 mmHg');
  assert.equal(rangeStatus(pressure, 12400), 'above');
  assert.equal(rangeStatus(pressure, 11800), 'in');
  assert.equal(rangeStatus({ ...pressure, target_high: null }, 11800), null);
  assert.equal(changeTone(pressure, -400), 'good');
  assert.equal(changeTone({ ...pressure, better: 'higher' }, -400), 'bad');
  assert.equal(changeTone({ ...pressure, better: 'none' }, -400), 'flat');
  const steps = { kind: 'single', unit: 'steps', decimals: 0 };
  assert.equal(fmtReading(steps, { value: 843200 }), '8,432 steps');
});

test('income: amounts become monthly and the pie splits gross or take-home pay', () => {
  const line = (kind, amount, frequency, extra = {}) => ({ kind, name: kind, amount, frequency, is_saving: 0, ...extra });
  const lines = [
    line('income', 12600000, 'yearly'), // $10,500 a month
    line('income', 40000, 'monthly'),
    line('tax', 2000, 'percent'), // 20% of $10,900
    line('pretax', 600, 'percent', { is_saving: 1 }), // 6% of $10,900
    line('pretax', 9500, 'biweekly'), // $205.83 a month
    line('fixed', 300000, 'monthly'),
    line('flexible', 120000, 'monthly'),
    line('savings', 150000, 'monthly'),
  ];
  const s = incomeSummary(lines);
  assert.equal(s.gross, 1090000);
  assert.equal(s.taxes, 218000);
  assert.equal(s.pretax, 65400 + 20583);
  assert.equal(s.net, 1090000 - 218000 - 85983);
  assert.equal(s.leftover, s.net - 300000 - 120000 - 150000);
  assert.equal(s.saved, 65400 + 150000);

  const pre = pieSlices(s, 'pre');
  assert.equal(pre.total, s.gross);
  assert.deepEqual(pre.slices.map((x) => x.id), ['tax', 'pretax', 'fixed', 'flexible', 'savings', 'left']);
  assert.equal(pre.slices.reduce((t, x) => t + x.value, 0), s.gross);

  const post = pieSlices(s, 'post');
  assert.equal(post.total, s.net);
  assert.deepEqual(post.slices.map((x) => x.id), ['fixed', 'flexible', 'savings', 'left']);

  const over = pieSlices(incomeSummary([line('income', 100000, 'monthly'), line('fixed', 150000, 'monthly')]), 'post');
  assert.equal(over.over, 50000);
  assert.equal(over.base, 150000);
  assert.ok(!over.slices.some((x) => x.id === 'left'));
});

test('finance: net worth carries balances forward month to month', () => {
  const accounts = [
    { id: 1, kind: 'asset' },
    { id: 2, kind: 'liability' },
  ];
  const balances = [
    { account_id: 1, as_of: '2026-09-01', amount: 10000 },
    { account_id: 2, as_of: '2026-09-15', amount: 3000 },
    { account_id: 1, as_of: '2026-11-01', amount: 12000 },
  ];
  const series = netWorthSeries(accounts, balances, '2026-11-20');
  assert.deepEqual(
    series.map((p) => [p.month, p.net]),
    [
      ['2026-09', 7000],
      ['2026-10', 7000],
      ['2026-11', 9000],
    ],
  );
});
