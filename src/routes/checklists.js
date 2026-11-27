import { notFound } from '../app.js';
import { CATEGORIES, INTERVALS, occursIn, overdueList, thisMonth, yearSummary } from '../domain/checklists.js';
import { monthKey } from '../lib/dates.js';
import { checklistsPage, itemFormPage } from '../views/checklists.js';
import { loadList } from './data.js';
import { FormReader, idParam } from './forms.js';

function categoriesFor(db) {
  const used = db.prepare('SELECT DISTINCT category FROM checklist_items').all().map((r) => r.category);
  return [...new Set([...CATEGORIES, ...used])];
}

function readItem(form) {
  const f = new FormReader(form);
  const every = f.int('every_months', 'Repeats', { min: 1, max: 12, required: true });
  if (every !== null && !INTERVALS.some((i) => i.months === every)) f.errors.push('Pick how often it repeats.');
  const item = {
    title: f.text('title', 'The item', { required: true, max: 120 }),
    category: f.text('category', 'Category', { required: true, max: 40 }),
    every_months: every ?? 12,
    anchor_month: every === 1 ? 1 : (f.int('anchor_month', 'Due in', { min: 1, max: 12, required: true }) ?? 1),
    due_day: f.int('due_day', 'Day of the month', { min: 1, max: 31 }),
    notes: f.text('notes', 'Notes', { max: 2000 }),
  };
  return { f, item };
}

function rawValues(form) {
  const v = {};
  for (const k of ['title', 'category', 'every_months', 'anchor_month', 'due_day', 'notes']) v[k] = form.get(k) ?? '';
  return v;
}

function findItem(ctx) {
  const item = ctx.db.prepare('SELECT * FROM checklist_items WHERE id = ?').get(idParam(ctx));
  if (!item) throw notFound('That item');
  return item;
}

function historyFor(db, id) {
  return db.prepare('SELECT period, done_on FROM checklist_done WHERE item_id = ? ORDER BY period DESC LIMIT 12').all(id);
}

export default function routes(route) {
  route('GET', '/checklists', (ctx) => {
    const list = loadList(ctx);
    const thisYear = Number(ctx.today.slice(0, 4));
    const asked = Number(ctx.query.get('year'));
    const year = Number.isInteger(asked) && asked >= 2000 && asked <= 2100 ? asked : thisYear;
    return checklistsPage(ctx, {
      list,
      month: thisMonth(list),
      overdue: overdueList(list),
      summary: yearSummary(list, thisYear),
      year,
      yearSummary: yearSummary(list, year),
    });
  });

  route('GET', '/checklists/new', (ctx) => {
    const every = Number(ctx.query.get('every'));
    return itemFormPage(ctx, {
      item: null,
      values: {
        title: '',
        category: CATEGORIES[0],
        every_months: INTERVALS.some((i) => i.months === every) ? every : 1,
        anchor_month: Number(ctx.today.slice(5, 7)),
        due_day: '',
        notes: '',
      },
      errors: [],
      categories: categoriesFor(ctx.db),
    });
  });

  route('POST', '/checklists', (ctx) => {
    const { f, item } = readItem(ctx.form);
    if (!f.ok) {
      return { status: 400, html: itemFormPage(ctx, { item: null, values: rawValues(ctx.form), errors: f.errors, categories: categoriesFor(ctx.db) }) };
    }
    ctx.db
      .prepare('INSERT INTO checklist_items (title, category, every_months, anchor_month, due_day, notes, starts_on) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(item.title, item.category, item.every_months, item.anchor_month, item.due_day, item.notes, monthKey(ctx.today));
    ctx.setFlash(`Added “${item.title}”.`);
    return { redirect: '/checklists' };
  });

  route('GET', '/checklists/:id', (ctx) => {
    const item = findItem(ctx);
    return itemFormPage(ctx, {
      item,
      values: { ...item, due_day: item.due_day ?? '' },
      errors: [],
      categories: categoriesFor(ctx.db),
      history: historyFor(ctx.db, item.id),
    });
  });

  route('POST', '/checklists/:id', (ctx) => {
    const existing = findItem(ctx);
    const { f, item } = readItem(ctx.form);
    if (!f.ok) {
      return {
        status: 400,
        html: itemFormPage(ctx, { item: existing, values: rawValues(ctx.form), errors: f.errors, categories: categoriesFor(ctx.db), history: historyFor(ctx.db, existing.id) }),
      };
    }
    ctx.db
      .prepare('UPDATE checklist_items SET title = ?, category = ?, every_months = ?, anchor_month = ?, due_day = ?, notes = ? WHERE id = ?')
      .run(item.title, item.category, item.every_months, item.anchor_month, item.due_day, item.notes, existing.id);
    ctx.setFlash('Saved.');
    return { redirect: '/checklists' };
  });

  // Marks one occurrence (the item's due date in `period`) done, or undoes it.
  route('POST', '/checklists/:id/toggle', (ctx) => {
    const item = findItem(ctx);
    const period = ctx.form.get('period') || '';
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period) || !occursIn(item, period)) {
      ctx.setFlash("That month isn't one this item is due in.");
      return { redirect: ctx.returnTo('/checklists') };
    }
    const done = ctx.db.prepare('SELECT 1 FROM checklist_done WHERE item_id = ? AND period = ?').get(item.id, period);
    if (done) {
      ctx.db.prepare('DELETE FROM checklist_done WHERE item_id = ? AND period = ?').run(item.id, period);
    } else {
      ctx.db.prepare('INSERT INTO checklist_done (item_id, period, done_on) VALUES (?, ?, ?)').run(item.id, period, ctx.today);
      // Marking an earlier month done means tracking clearly covered it.
      if (period < item.starts_on) ctx.db.prepare('UPDATE checklist_items SET starts_on = ? WHERE id = ?').run(period, item.id);
    }
    return { redirect: ctx.returnTo('/checklists') };
  });

  route('POST', '/checklists/:id/delete', (ctx) => {
    const item = findItem(ctx);
    ctx.db.prepare('DELETE FROM checklist_items WHERE id = ?').run(item.id);
    ctx.setFlash(`Deleted “${item.title}”.`);
    return { redirect: '/checklists' };
  });
}
