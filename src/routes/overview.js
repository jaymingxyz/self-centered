import { dueSoon, overdueList, yearSummary } from '../domain/checklists.js';
import { isEmpty } from '../db.js';
import { overviewPage } from '../views/overview.js';
import { loadAllGoals, loadFinance, loadList } from './data.js';

export default function routes(route) {
  route('GET', '/', (ctx) => {
    const finance = loadFinance(ctx);
    const goals = loadAllGoals(ctx, finance);
    const list = loadList(ctx);
    return overviewPage(ctx, {
      empty: isEmpty(ctx.db),
      finance,
      goals,
      soon: dueSoon(list, 7),
      overdue: overdueList(list),
      summary: yearSummary(list, Number(ctx.today.slice(0, 4))),
    });
  });
}
