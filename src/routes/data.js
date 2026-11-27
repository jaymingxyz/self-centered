import { loadChecklist } from '../domain/checklists.js';
import { financeSnapshot } from '../domain/finance.js';
import { loadGoals } from '../domain/goals.js';

// Loaders shared by several pages. Goals need the finance snapshot so
// account-linked and net-worth goals can read live balances.

export function loadFinance(ctx) {
  return financeSnapshot(ctx.db, ctx.today);
}

export function loadAllGoals(ctx, finance = loadFinance(ctx)) {
  return loadGoals(ctx.db, {
    today: ctx.today,
    netWorth: finance.totals.net,
    balanceOf: (id) => finance.byId.get(id)?.balance ?? null,
  });
}

export function loadList(ctx) {
  return loadChecklist(ctx.db, ctx.today);
}
