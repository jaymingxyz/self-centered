import { notFound } from '../app.js';
import { areasFor } from '../domain/goals.js';
import { addDays, isValidDate } from '../lib/dates.js';
import { editable } from '../lib/money.js';
import { goalFormPage } from '../views/goal-form.js';
import { TIMELINE_RANGES, timelinePage } from '../views/timeline.js';
import { loadAllGoals, loadFinance } from './data.js';
import { FormReader, idParam } from './forms.js';

const FIELDS = ['title', 'area', 'start_date', 'target_date', 'measure', 'source', 'account_id', 'start_value', 'target_value', 'current_value', 'unit', 'notes', 'done_on'];

function rawValues(form) {
  const v = {};
  for (const k of FIELDS) v[k] = form.get(k) ?? '';
  return v;
}

function valuesFromGoal(g) {
  return {
    ...g,
    account_id: g.account_id ?? '',
    start_value: editable(g.start_value),
    target_value: editable(g.target_value),
    current_value: editable(g.current_value),
    done_on: g.done_on ?? '',
  };
}

function nextYear(today) {
  const same = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
  return isValidDate(same) ? same : addDays(today, 365);
}

// Validates the goal form. Blank starting values default to where things
// stand today: the account balance, net worth, or zero.
function readGoal(ctx, finance, existing) {
  const f = new FormReader(ctx.form);
  const g = {
    title: f.text('title', 'The goal', { required: true, max: 120 }),
    area: f.text('area', 'Area of life', { required: true, max: 40 }),
    start_date: f.date('start_date', 'Start'),
    target_date: f.date('target_date', 'Target date'),
    measure: f.choice('measure', 'way to measure it', ['money', 'count', 'none'], 'none'),
    notes: f.text('notes', 'Notes', { max: 2000 }),
    unit: f.text('unit', 'Counting', { max: 30 }),
  };
  if (g.start_date && g.target_date && g.target_date <= g.start_date) {
    f.errors.push('The target date needs to come after the start.');
  }
  g.source = g.measure === 'money' ? f.choice('source', 'source', ['manual', 'account', 'networth'], 'manual') : 'manual';
  g.account_id = null;
  if (g.source === 'account') {
    const account = finance.byId.get(Number(f.raw('account_id')));
    if (!account || account.closed) f.errors.push('Pick the account this goal follows.');
    else g.account_id = account.id;
  }
  if (g.measure === 'none') {
    Object.assign(g, { start_value: 0, target_value: 0, current_value: 0 });
  } else {
    const live = g.source === 'account' ? (finance.byId.get(g.account_id)?.balance ?? 0) : g.source === 'networth' ? finance.totals.net : null;
    g.start_value = f.amount('start_value', 'Starting from') ?? live ?? 0;
    g.target_value = f.amount('target_value', 'Target', { required: true }) ?? 0;
    g.current_value = g.source === 'manual' ? (f.amount('current_value', 'Where you are now') ?? g.start_value) : (existing?.current_value ?? 0);
    if (f.ok && g.target_value === g.start_value) f.errors.push('The target needs to be different from the starting point.');
  }
  if (g.measure !== 'count') g.unit = '';
  g.done_on = existing?.done_on ? f.date('done_on', 'Finished on') : null;
  return { f, g };
}

function formContext(ctx, finance, goals) {
  return {
    areas: areasFor(goals),
    accounts: [...finance.assets, ...finance.liabilities],
  };
}

function findGoal(ctx, goals) {
  const goal = goals.find((g) => g.id === idParam(ctx));
  if (!goal) throw notFound('That goal');
  return goal;
}

function save(db, g, id) {
  const cols = ['title', 'area', 'start_date', 'target_date', 'measure', 'source', 'account_id', 'start_value', 'target_value', 'current_value', 'unit', 'notes', 'done_on'];
  const vals = cols.map((c) => g[c]);
  if (id) {
    db.prepare(`UPDATE goals SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...vals, id);
    return id;
  }
  return Number(db.prepare(`INSERT INTO goals (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...vals).lastInsertRowid);
}

export default function routes(route) {
  route('GET', '/timeline', (ctx) => {
    const finance = loadFinance(ctx);
    const goals = loadAllGoals(ctx, finance);
    const areas = areasFor(goals);
    const filter = areas.includes(ctx.query.get('area')) ? ctx.query.get('area') : null;
    const range = TIMELINE_RANGES.some((r) => r.id === ctx.query.get('range')) ? ctx.query.get('range') : '6y';
    const shown = filter ? goals.filter((g) => g.area === filter) : goals;
    const wanted = Number(ctx.query.get('goal'));
    const selected =
      shown.find((g) => g.id === wanted) ?? shown.find((g) => g.status === 'active') ?? shown[0] ?? null;
    return timelinePage(ctx, { goals, areas, filter, range, selected, accounts: finance.byId });
  });

  route('GET', '/goals/new', (ctx) => {
    const finance = loadFinance(ctx);
    const goals = loadAllGoals(ctx, finance);
    const areas = areasFor(goals);
    const area = ctx.query.get('area');
    const values = {
      ...Object.fromEntries(FIELDS.map((k) => [k, ''])),
      area: areas.includes(area) ? area : 'Money',
      start_date: ctx.today,
      target_date: nextYear(ctx.today),
      measure: 'money',
      source: 'manual',
    };
    return goalFormPage(ctx, { goal: null, values, errors: [], ...formContext(ctx, finance, goals) });
  });

  route('POST', '/goals', (ctx) => {
    const finance = loadFinance(ctx);
    const { f, g } = readGoal(ctx, finance, null);
    if (!f.ok) {
      const goals = loadAllGoals(ctx, finance);
      return { status: 400, html: goalFormPage(ctx, { goal: null, values: rawValues(ctx.form), errors: f.errors, ...formContext(ctx, finance, goals) }) };
    }
    const id = save(ctx.db, g);
    ctx.setFlash(`Added “${g.title}”.`);
    return { redirect: `/timeline?goal=${id}` };
  });

  route('GET', '/goals/:id/edit', (ctx) => {
    const finance = loadFinance(ctx);
    const goals = loadAllGoals(ctx, finance);
    const goal = findGoal(ctx, goals);
    const raw = ctx.db.prepare('SELECT * FROM goals WHERE id = ?').get(goal.id);
    return goalFormPage(ctx, { goal, values: valuesFromGoal(raw), errors: [], ...formContext(ctx, finance, goals) });
  });

  route('POST', '/goals/:id', (ctx) => {
    const finance = loadFinance(ctx);
    const goals = loadAllGoals(ctx, finance);
    const goal = findGoal(ctx, goals);
    const existing = ctx.db.prepare('SELECT * FROM goals WHERE id = ?').get(goal.id);
    const { f, g } = readGoal(ctx, finance, existing);
    if (!f.ok) {
      return { status: 400, html: goalFormPage(ctx, { goal, values: rawValues(ctx.form), errors: f.errors, ...formContext(ctx, finance, goals) }) };
    }
    save(ctx.db, g, goal.id);
    ctx.setFlash('Saved.');
    return { redirect: `/timeline?goal=${goal.id}` };
  });

  route('POST', '/goals/:id/progress', (ctx) => {
    const goal = ctx.db.prepare('SELECT * FROM goals WHERE id = ?').get(idParam(ctx));
    if (!goal) throw notFound('That goal');
    const f = new FormReader(ctx.form);
    const value = f.amount('current', 'Progress', { required: true });
    if (value !== null) {
      ctx.db.prepare('UPDATE goals SET current_value = ? WHERE id = ?').run(value, goal.id);
      ctx.setFlash('Progress updated.');
    } else ctx.setFlash('Progress needs a number.');
    return { redirect: ctx.returnTo(`/timeline?goal=${goal.id}`) };
  });

  route('POST', '/goals/:id/done', (ctx) => {
    const goal = ctx.db.prepare('SELECT * FROM goals WHERE id = ?').get(idParam(ctx));
    if (!goal) throw notFound('That goal');
    const doneOn = goal.done_on ? null : ctx.today;
    ctx.db.prepare('UPDATE goals SET done_on = ? WHERE id = ?').run(doneOn, goal.id);
    ctx.setFlash(doneOn ? `Nice work. “${goal.title}” is done.` : `Reopened “${goal.title}”.`);
    return { redirect: ctx.returnTo(`/timeline?goal=${goal.id}`) };
  });

  route('POST', '/goals/:id/delete', (ctx) => {
    const goal = ctx.db.prepare('SELECT * FROM goals WHERE id = ?').get(idParam(ctx));
    if (!goal) throw notFound('That goal');
    ctx.db.prepare('DELETE FROM goals WHERE id = ?').run(goal.id);
    ctx.setFlash(`Deleted “${goal.title}”.`);
    return { redirect: '/timeline' };
  });
}
