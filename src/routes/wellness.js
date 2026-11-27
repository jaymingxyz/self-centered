import { notFound } from '../app.js';
import { nextDue } from '../domain/checklists.js';
import { BETTER, PRESETS, loadHealth } from '../domain/health.js';
import { editable } from '../lib/money.js';
import { logPage, metricPage, newMetricPage, wellnessPage } from '../views/wellness.js';
import { loadAllGoals, loadList } from './data.js';
import { FormReader, idParam } from './forms.js';

// The page shows the Wellness area and category, and also anything someone
// files under a custom "Health" area or category.
const WELLNESS_NAMES = ['health', 'wellness'];

const METRIC_FIELDS =['name', 'unit', 'kind', 'label1', 'label2', 'better', 'decimals', 'target_low', 'target_high'];

function rawValues(form, fields) {
  const v = {};
  for (const k of fields) v[k] = form.get(k) ?? '';
  return v;
}

function valuesFromMetric(m) {
  return { ...m, target_low: editable(m.target_low), target_high: editable(m.target_high) };
}

function readMetric(form, existing) {
  const f = new FormReader(form);
  const m = {
    name: f.text('name', 'Name', { required: true, max: 60 }),
    unit: f.text('unit', 'Unit', { max: 20 }),
    kind: existing ? existing.kind : f.choice('kind', 'kind of reading', ['single', 'pair'], 'single'),
    better: f.choice('better', 'direction', BETTER.map((b) => b.id), 'none'),
    decimals: f.int('decimals', 'Precision', { min: 0, max: 2 }) ?? 1,
    target_low: f.amount('target_low', 'At least'),
    target_high: f.amount('target_high', 'At most'),
  };
  m.label1 = m.kind === 'pair' ? f.text('label1', 'First number', { max: 30 }) : '';
  m.label2 = m.kind === 'pair' ? f.text('label2', 'Second number', { max: 30 }) : '';
  if (m.target_low !== null && m.target_high !== null && m.target_low > m.target_high) {
    f.errors.push('The bottom of your range needs to be below the top.');
  }
  return { f, m };
}

// Reads a reading's numbers; pairs need both.
function readEntry(f, metric, today) {
  const value = f.amount('value', metric.kind === 'pair' ? metric.label1 || 'The first number' : 'The reading', { required: true });
  let value2 = null;
  if (metric.kind === 'pair') value2 = f.amount('value2', metric.label2 || 'The second number', { required: true });
  const date = f.date('measured_on', 'The date');
  if (date && date > today) f.errors.push("The date can't be in the future.");
  return { value, value2, date, note: f.text('note', 'Note', { max: 200 }) };
}

function saveEntry(db, metricId, e) {
  db.prepare(
    `INSERT INTO health_entries (metric_id, measured_on, value, value2, note) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (metric_id, measured_on) DO UPDATE SET value = excluded.value, value2 = excluded.value2, note = excluded.note`,
  ).run(metricId, e.date, e.value, e.value2, e.note);
}

function findMetric(ctx, metrics) {
  const metric = metrics.find((m) => m.id === idParam(ctx));
  if (!metric) throw notFound('That measurement');
  return metric;
}

function emptyMetric(ctx, preset) {
  return {
    name: '',
    unit: '',
    kind: 'single',
    label1: '',
    label2: '',
    better: 'none',
    decimals: 1,
    target_low: '',
    target_high: '',
    ...preset,
    value: '',
    value2: '',
    measured_on: ctx.today,
  };
}

export default function routes(route) {
  route('GET', '/wellness', (ctx) => {
    const metrics = loadHealth(ctx.db, ctx.today);
    const list = loadList(ctx);
    const checkups = list.items
      .filter((i) => WELLNESS_NAMES.includes(i.category.toLowerCase()))
      .map((item) => ({ item, next: nextDue(list, item) }))
      .sort((a, b) => (a.next?.due ?? '9999').localeCompare(b.next?.due ?? '9999'));
    const goals = loadAllGoals(ctx).filter((g) => WELLNESS_NAMES.includes(g.area.toLowerCase()) && g.status !== 'done');
    return wellnessPage(ctx, { metrics, checkups, goals });
  });

  // The page used to be called Health; keep old links and bookmarks working.
  for (const old of ['/health', '/health/log', '/health/metrics/new', '/health/metrics/:id']) {
    route('GET', old, (ctx) => ({ redirect: ctx.path.replace(/^\/health/, '/wellness') + ctx.url.search }));
  }

  route('GET', '/wellness/metrics/new', (ctx) => {
    const preset = PRESETS.find((p) => p.id === ctx.query.get('preset'));
    const { id: _id, ...fields } = preset ?? {};
    return newMetricPage(ctx, { values: emptyMetric(ctx, fields), errors: [] });
  });

  route('POST', '/wellness/metrics', (ctx) => {
    const { f, m } = readMetric(ctx.form, null);
    const hasFirst = f.raw('value') !== '';
    const entry = hasFirst ? readEntry(f, m, ctx.today) : null;
    if (!f.ok) {
      return {
        status: 400,
        html: newMetricPage(ctx, { values: rawValues(ctx.form, [...METRIC_FIELDS, 'value', 'value2', 'measured_on']), errors: f.errors }),
      };
    }
    const id = Number(
      ctx.db
        .prepare('INSERT INTO health_metrics (name, unit, kind, label1, label2, better, decimals, target_low, target_high) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(m.name, m.unit, m.kind, m.label1, m.label2, m.better, m.decimals, m.target_low, m.target_high).lastInsertRowid,
    );
    if (entry) saveEntry(ctx.db, id, entry);
    ctx.setFlash(`Now tracking ${m.name}.`);
    return { redirect: entry ? '/wellness' : `/wellness/log?metric=${id}` };
  });

  route('GET', '/wellness/metrics/:id', (ctx) => {
    const metric = findMetric(ctx, loadHealth(ctx.db, ctx.today));
    return metricPage(ctx, {
      metric,
      range: ctx.query.get('range'),
      showAll: ctx.query.get('all') === '1',
      values: valuesFromMetric(metric),
      errors: [],
    });
  });

  route('POST', '/wellness/metrics/:id', (ctx) => {
    const metric = findMetric(ctx, loadHealth(ctx.db, ctx.today));
    const { f, m } = readMetric(ctx.form, metric);
    if (!f.ok) {
      return {
        status: 400,
        html: metricPage(ctx, { metric, range: null, showAll: false, values: { ...rawValues(ctx.form, METRIC_FIELDS), kind: metric.kind }, errors: f.errors }),
      };
    }
    ctx.db
      .prepare('UPDATE health_metrics SET name = ?, unit = ?, label1 = ?, label2 = ?, better = ?, decimals = ?, target_low = ?, target_high = ? WHERE id = ?')
      .run(m.name, m.unit, m.label1, m.label2, m.better, m.decimals, m.target_low, m.target_high, metric.id);
    ctx.setFlash('Saved.');
    return { redirect: `/wellness/metrics/${metric.id}` };
  });

  route('POST', '/wellness/metrics/:id/archive', (ctx) => {
    const metric = findMetric(ctx, loadHealth(ctx.db, ctx.today));
    ctx.db.prepare('UPDATE health_metrics SET archived = ? WHERE id = ?').run(metric.archived ? 0 : 1, metric.id);
    ctx.setFlash(metric.archived ? `${metric.name} is back on the Wellness page.` : `Archived ${metric.name}.`);
    return { redirect: metric.archived ? `/wellness/metrics/${metric.id}` : '/wellness' };
  });

  route('POST', '/wellness/metrics/:id/delete', (ctx) => {
    const metric = findMetric(ctx, loadHealth(ctx.db, ctx.today));
    ctx.db.prepare('DELETE FROM health_metrics WHERE id = ?').run(metric.id);
    ctx.setFlash(`Deleted ${metric.name}.`);
    return { redirect: '/wellness' };
  });

  route('GET', '/wellness/log', (ctx) => {
    const metrics = loadHealth(ctx.db, ctx.today).filter((m) => !m.archived);
    if (!metrics.length) return { redirect: '/wellness/metrics/new' };
    const metric = metrics.find((m) => m.id === Number(ctx.query.get('metric'))) ?? null;
    return logPage(ctx, {
      metrics,
      metric,
      values: { metric_id: metric?.id ?? metrics[0].id, value: '', value2: '', measured_on: ctx.today, note: '' },
      errors: [],
    });
  });

  route('POST', '/wellness/entries', (ctx) => {
    const metrics = loadHealth(ctx.db, ctx.today);
    const metric = metrics.find((m) => m.id === Number(ctx.form.get('metric_id')));
    if (!metric) throw notFound('That measurement');
    const f = new FormReader(ctx.form);
    const entry = readEntry(f, metric, ctx.today);
    if (!f.ok) {
      const fromLogPage = ctx.form.get('return_to') === `/wellness/metrics/${metric.id}`;
      return {
        status: 400,
        html: logPage(ctx, {
          metrics: metrics.filter((m) => !m.archived),
          metric: fromLogPage ? metric : null,
          values: { ...rawValues(ctx.form, ['value', 'value2', 'measured_on', 'note']), metric_id: metric.id },
          errors: f.errors,
        }),
      };
    }
    saveEntry(ctx.db, metric.id, entry);
    ctx.setFlash(`Logged ${metric.name.toLowerCase()}.`);
    return { redirect: ctx.returnTo(`/wellness/metrics/${metric.id}`) };
  });

  route('POST', '/wellness/entries/:id/delete', (ctx) => {
    const entry = ctx.db.prepare('SELECT * FROM health_entries WHERE id = ?').get(idParam(ctx));
    if (!entry) throw notFound('That reading');
    ctx.db.prepare('DELETE FROM health_entries WHERE id = ?').run(entry.id);
    ctx.setFlash('Reading removed.');
    return { redirect: `/wellness/metrics/${entry.metric_id}` };
  });
}
