import { notFound } from '../app.js';
import { FREQUENCIES, KINDS, PERCENT_KINDS, incomeSummary } from '../domain/income.js';
import { editable } from '../lib/money.js';
import { incomePage, lineFormPage, VIEWS } from '../views/income.js';
import { loadAllGoals } from './data.js';
import { FormReader, idParam } from './forms.js';

const KIND_IDS = KINDS.map((k) => k.id);
const FREQUENCY_IDS = FREQUENCIES.map((f) => f.id);

function loadLines(db) {
  return db.prepare('SELECT * FROM budget_lines ORDER BY id').all();
}

function readLine(form) {
  const f = new FormReader(form);
  const line = {
    kind: f.choice('kind', 'type', KIND_IDS),
    name: f.text('name', 'Name', { required: true, max: 60 }),
    amount: f.amount('amount', 'Amount', { required: true }),
    frequency: f.choice('frequency', 'frequency', FREQUENCY_IDS, 'monthly'),
    note: f.text('note', 'Note', { max: 120 }),
  };
  line.is_saving = line.kind === 'pretax' && form.get('is_saving') === '1' ? 1 : 0;
  if (line.amount !== null && line.amount < 0) f.errors.push("The amount can't be negative.");
  if (line.frequency === 'percent') {
    if (!PERCENT_KINDS.includes(line.kind)) f.errors.push('Only taxes and paycheck deductions can be a percent of gross pay.');
    else if (line.amount > 10000) f.errors.push("A percent can't be more than 100.");
  }
  return { f, line };
}

function rawValues(form) {
  return {
    kind: form.get('kind') ?? 'income',
    name: form.get('name') ?? '',
    amount: form.get('amount') ?? '',
    frequency: form.get('frequency') ?? 'monthly',
    is_saving: form.get('is_saving') === '1',
    note: form.get('note') ?? '',
  };
}

function findLine(ctx) {
  const line = ctx.db.prepare('SELECT * FROM budget_lines WHERE id = ?').get(idParam(ctx));
  if (!line) throw notFound('That line');
  return line;
}

// Active money goals that need saving toward (not paying down, and not the
// net worth goal, which grows with the market too).
function savingGoals(ctx) {
  return loadAllGoals(ctx).filter(
    (g) => g.status === 'active' && g.measure === 'money' && !g.paydown && g.source !== 'networth' && g.perMonth > 0,
  );
}

export default function routes(route) {
  route('GET', '/income', (ctx) => {
    const view = VIEWS.some((v) => v.id === ctx.query.get('view')) ? ctx.query.get('view') : 'pre';
    return incomePage(ctx, { summary: incomeSummary(loadLines(ctx.db)), view, goals: savingGoals(ctx) });
  });

  route('GET', '/income/lines/new', (ctx) => {
    const kind = KIND_IDS.includes(ctx.query.get('kind')) ? ctx.query.get('kind') : 'income';
    return lineFormPage(ctx, {
      line: null,
      values: { kind, name: '', amount: '', frequency: 'monthly', is_saving: kind === 'pretax', note: '' },
      errors: [],
    });
  });

  route('POST', '/income/lines', (ctx) => {
    const { f, line } = readLine(ctx.form);
    if (!f.ok) return { status: 400, html: lineFormPage(ctx, { line: null, values: rawValues(ctx.form), errors: f.errors }) };
    ctx.db
      .prepare('INSERT INTO budget_lines (kind, name, amount, frequency, is_saving, note) VALUES (?, ?, ?, ?, ?, ?)')
      .run(line.kind, line.name, line.amount, line.frequency, line.is_saving, line.note);
    ctx.setFlash(`Added ${line.name}.`);
    return { redirect: '/income' };
  });

  route('GET', '/income/lines/:id', (ctx) => {
    const line = findLine(ctx);
    return lineFormPage(ctx, {
      line,
      values: { ...line, amount: editable(line.amount), is_saving: Boolean(line.is_saving) },
      errors: [],
    });
  });

  route('POST', '/income/lines/:id', (ctx) => {
    const existing = findLine(ctx);
    const { f, line } = readLine(ctx.form);
    if (!f.ok) return { status: 400, html: lineFormPage(ctx, { line: existing, values: rawValues(ctx.form), errors: f.errors }) };
    ctx.db
      .prepare('UPDATE budget_lines SET kind = ?, name = ?, amount = ?, frequency = ?, is_saving = ?, note = ? WHERE id = ?')
      .run(line.kind, line.name, line.amount, line.frequency, line.is_saving, line.note, existing.id);
    ctx.setFlash('Saved.');
    return { redirect: '/income' };
  });

  route('POST', '/income/lines/:id/delete', (ctx) => {
    const line = findLine(ctx);
    ctx.db.prepare('DELETE FROM budget_lines WHERE id = ?').run(line.id);
    ctx.setFlash(`Deleted ${line.name}.`);
    return { redirect: '/income' };
  });
}
