import { notFound } from '../app.js';
import { transaction } from '../db.js';
import { ASSET_CATEGORIES } from '../domain/finance.js';
import { accountPage, newAccountPage, RANGES, updateBalancesPage, wealthPage } from '../views/wealth.js';
import { loadFinance } from './data.js';
import { FormReader, idParam } from './forms.js';

const CATEGORY_IDS = ASSET_CATEGORIES.map((c) => c.id);

function upsertBalance(db, accountId, asOf, amount) {
  db.prepare(
    `INSERT INTO balances (account_id, as_of, amount) VALUES (?, ?, ?)
     ON CONFLICT (account_id, as_of) DO UPDATE SET amount = excluded.amount`,
  ).run(accountId, asOf, amount);
}

function readAccount(form, { isNew }) {
  const f = new FormReader(form);
  const kind = f.choice('kind', 'Type', ['asset', 'liability']);
  const values = {
    name: f.text('name', 'Name', { required: true, max: 80 }),
    note: f.text('note', 'Note', { max: 120 }),
    kind,
    category: kind === 'asset' ? f.choice('category', 'Category', CATEGORY_IDS, 'other') : 'debt',
  };
  if (isNew) {
    values.balance = f.raw('balance');
    values.amount = f.amount('balance', 'Current balance');
    values.as_of = f.date('as_of', 'As of', { required: false }) ?? null;
  }
  return { f, values };
}

function findAccount(ctx) {
  const finance = loadFinance(ctx);
  const account = finance.byId.get(idParam(ctx));
  if (!account) throw notFound('That account');
  return { finance, account };
}

export default function routes(route) {
  route('GET', '/wealth', (ctx) => {
    const range = RANGES.some((r) => r.id === ctx.query.get('range')) ? ctx.query.get('range') : '1y';
    return wealthPage(ctx, { finance: loadFinance(ctx), range });
  });

  // The page used to be called Financials; keep old links and bookmarks working.
  route('GET', '/financials', (ctx) => ({ redirect: `/wealth${ctx.url.search}` }));
  route('GET', '/financials/update', () => ({ redirect: '/wealth/update' }));

  route('GET', '/wealth/update', (ctx) => {
    const finance = loadFinance(ctx);
    if (!finance.assets.length && !finance.liabilities.length) return { redirect: '/accounts/new' };
    return updateBalancesPage(ctx, { finance, asOf: ctx.today, values: {}, errors: [] });
  });

  route('POST', '/wealth/update', (ctx) => {
    const finance = loadFinance(ctx);
    const f = new FormReader(ctx.form);
    const asOf = f.date('as_of', 'The date');
    if (asOf && asOf > ctx.today) f.errors.push("The date can't be in the future.");
    const open = [...finance.assets, ...finance.liabilities];
    const values = {};
    const updates = [];
    for (const a of open) {
      const text = f.raw(`bal_${a.id}`);
      values[a.id] = text;
      if (!text) continue;
      const amount = f.amount(`bal_${a.id}`, a.name, { required: true });
      if (amount !== null) updates.push([a.id, amount]);
    }
    if (!f.ok) {
      return { status: 400, html: updateBalancesPage(ctx, { finance, asOf: f.raw('as_of'), values, errors: f.errors }) };
    }
    transaction(ctx.db, () => {
      for (const [id, amount] of updates) upsertBalance(ctx.db, id, asOf, amount);
    });
    ctx.setFlash(`Saved ${updates.length} balance${updates.length === 1 ? '' : 's'}.`);
    return { redirect: '/wealth' };
  });

  route('GET', '/accounts/new', (ctx) => {
    const kind = ctx.query.get('kind') === 'liability' ? 'liability' : 'asset';
    return newAccountPage(ctx, {
      values: { name: '', note: '', kind, category: 'cash', balance: '', as_of: ctx.today },
      errors: [],
    });
  });

  route('POST', '/accounts', (ctx) => {
    const { f, values } = readAccount(ctx.form, { isNew: true });
    if (values.as_of && values.as_of > ctx.today) f.errors.push("The balance date can't be in the future.");
    if (!f.ok) return { status: 400, html: newAccountPage(ctx, { values, errors: f.errors }) };
    transaction(ctx.db, () => {
      const { lastInsertRowid } = ctx.db
        .prepare('INSERT INTO accounts (name, note, kind, category) VALUES (?, ?, ?, ?)')
        .run(values.name, values.note, values.kind, values.category);
      if (values.amount !== null) upsertBalance(ctx.db, Number(lastInsertRowid), values.as_of ?? ctx.today, values.amount);
    });
    ctx.setFlash(`Added ${values.name}.`);
    return { redirect: '/wealth' };
  });

  route('GET', '/accounts/:id', (ctx) => {
    const { account } = findAccount(ctx);
    return accountPage(ctx, { account, values: account, errors: [] });
  });

  route('POST', '/accounts/:id', (ctx) => {
    const { account } = findAccount(ctx);
    const form = new URLSearchParams(ctx.form);
    form.set('kind', account.kind);
    const { f, values } = readAccount(form, { isNew: false });
    if (!f.ok) return { status: 400, html: accountPage(ctx, { account, values: { ...account, ...values }, errors: f.errors }) };
    ctx.db
      .prepare('UPDATE accounts SET name = ?, note = ?, category = ? WHERE id = ?')
      .run(values.name, values.note, values.category, account.id);
    ctx.setFlash('Saved.');
    return { redirect: '/wealth' };
  });

  route('POST', '/accounts/:id/close', (ctx) => {
    const { account } = findAccount(ctx);
    transaction(ctx.db, () => {
      ctx.db.prepare('UPDATE accounts SET closed = 1 WHERE id = ?').run(account.id);
      if (account.balance !== 0) upsertBalance(ctx.db, account.id, ctx.today, 0);
    });
    ctx.setFlash(`Closed ${account.name}.`);
    return { redirect: '/wealth' };
  });

  route('POST', '/accounts/:id/reopen', (ctx) => {
    const { account } = findAccount(ctx);
    ctx.db.prepare('UPDATE accounts SET closed = 0 WHERE id = ?').run(account.id);
    ctx.setFlash(`Reopened ${account.name}. Add its current balance next.`);
    return { redirect: '/wealth/update' };
  });

  route('POST', '/accounts/:id/delete', (ctx) => {
    const { account } = findAccount(ctx);
    ctx.db.prepare('DELETE FROM accounts WHERE id = ?').run(account.id);
    ctx.setFlash(`Deleted ${account.name}.`);
    return { redirect: '/wealth' };
  });

  route('POST', '/balances/:id/delete', (ctx) => {
    const row = ctx.db.prepare('SELECT * FROM balances WHERE id = ?').get(idParam(ctx));
    if (!row) throw notFound('That balance');
    ctx.db.prepare('DELETE FROM balances WHERE id = ?').run(row.id);
    ctx.setFlash('Balance removed.');
    return { redirect: `/accounts/${row.account_id}` };
  });
}
