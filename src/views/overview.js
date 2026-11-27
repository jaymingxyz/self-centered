import { MONTHS, addMonths, fmtDate, fmtMonth, monthKey } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { sparkline } from './charts.js';
import { checkRow, overdueCallout } from './checklist-bits.js';
import { goalRow } from './goal-text.js';
import { layout, pageHead } from './layout.js';
import { bar, delta } from './ui.js';

function welcome() {
  return html`<section class="card welcome">
<div class="field"><h2 class="heading">Let's set things up</h2>
<p class="muted text-pretty">Self Centered keeps three things in one place: what you own and owe, the goals you're working toward, and the recurring chores that keep life running. Start with whichever you like.</p></div>
<div class="steps-grid">
<a href="/accounts/new"><span class="t">Add an account</span><span class="s">Checking, savings, a mortgage. Your net worth builds from these.</span></a>
<a href="/goals/new"><span class="t">Set a goal</span><span class="s">Save for something, pay something off, or hit a date.</span></a>
<a href="/checklists/new"><span class="t">Add a recurring item</span><span class="s">Dentist, taxes, filters: anything that comes around again.</span></a>
</div>
<form method="post" action="/settings/sample-data" class="form-actions">
<button class="btn" type="submit">Load sample data to look around</button>
<span class="small muted">You can erase it later in Settings.</span>
</form>
</section>`;
}

function netWorthCard(ctx, finance) {
  const { totals, changes, series } = finance;
  const year = changes.year;
  return html`<section class="card col-2" aria-labelledby="nw-title">
<div class="card-head"><h2 class="eyebrow" id="nw-title">Net worth</h2><a class="card-link" href="/wealth">Open wealth →</a></div>
${
  finance.hasData
    ? html`<div class="field">
<p class="figure xl">${ctx.money(totals.net)}</p>
<div class="badges">
${changes.month && delta(changes.month.amount, `${ctx.money(Math.abs(changes.month.amount))} this month`)}
${year &&
delta(
  year.amount,
  `${ctx.money(Math.abs(year.amount))} ${year.since ? `since ${fmtMonth(year.since)}` : 'this year'}${year.pct !== null ? `, ${year.amount >= 0 ? 'up' : 'down'} ${Math.abs(year.pct * 100).toFixed(1)}%` : ''}`,
)}
</div></div>
${series.length > 1 ? sparkline(ctx, series.slice(-13)) : html`<p class="chart-empty">Your trend line appears after next month's balance update.</p>`}
<dl class="facts big">
<div><dt>You own</dt><dd>${ctx.money(totals.own)}</dd></div>
<div><dt>You owe</dt><dd>${ctx.money(totals.owe)}</dd></div>
<div><dt>Cash on hand</dt><dd>${ctx.money(totals.cash)}</dd></div>
</dl>`
    : html`<div class="empty"><p>Add your accounts and their balances to see your net worth here.</p>
<a class="btn" href="/accounts/new">Add an account</a></div>`
}
</section>`;
}

function dueCard(ctx, soon, overdue) {
  return html`<section class="card tight col-1" aria-labelledby="due-title">
<div class="card-head"><h2 class="eyebrow" id="due-title">Due this week</h2><a class="card-link" href="/checklists">All checklists →</a></div>
${
  soon.length
    ? html`<ul class="list">${soon.slice(0, 5).map((o) => checkRow(ctx, o))}</ul>
${soon.length > 5 && html`<a class="card-link" href="/checklists">${soon.length - 5} more this week</a>`}`
    : html`<p class="muted">Nothing due in the next 7 days.</p>`
}
${overdue.length > 0 && html`<div class="mt-auto">${overdue.slice(0, 2).map((o) => overdueCallout(ctx, o))}
${overdue.length > 2 && html`<a class="card-link" href="/checklists">${overdue.length - 2} more overdue</a>`}</div>`}
</section>`;
}

function nextTwelve(ctx, goals) {
  const start = monthKey(ctx.today);
  const months = Array.from({ length: 12 }, (_, i) => addMonths(start, i));
  const open = goals.filter((g) => g.status !== 'done');
  return html`<section class="card tight" aria-labelledby="next-title">
<div class="card-head"><h2 class="eyebrow" id="next-title">The next twelve months</h2><a class="card-link" href="/timeline">Open timeline →</a></div>
<div class="scroll-x"><div class="months">
${months.map((key, i) => {
  const due = open.filter((g) => monthKey(g.target_date) === key);
  const m = Number(key.slice(5, 7));
  const name = m === 1 || i === 0 ? `${MONTHS[m - 1]}${m === 1 ? ` ${key.slice(0, 4)}` : ''}` : MONTHS[m - 1];
  const marker = i === 0 ? 'here' : due.length ? (due.some((g) => g.pace === 'behind') ? 'behind' : 'on') : null;
  return html`<div class="month${i === 0 ? ' now' : ''}">
<span class="mname">${name}</span>
<div class="line">${marker && html`<span class="marker ${marker}" aria-hidden="true"></span>`}</div>
<div class="goals">
${i === 0 && html`<div><span class="strong">You are here</span><span class="muted">${fmtDate(ctx.today, 'short')}</span></div>`}
${due.slice(0, 2).map(
  (g) => html`<div><a href="/timeline?goal=${g.id}">${g.title}</a><span class="muted">${pillText(g)}</span></div>`,
)}
${due.length > 2 && html`<a href="/timeline">+${due.length - 2} more</a>`}
</div>
</div>`;
})}
</div></div>
</section>`;
}

function pillText(g) {
  return { ahead: 'Ahead', onpace: 'On pace', behind: 'Behind pace', reached: 'Target hit', active: 'In progress', planned: 'Planned' }[g.pace];
}

function goalsCard(ctx, goals) {
  const active = goals.filter((g) => g.status === 'active');
  return html`<section class="card tight col-2" aria-labelledby="goals-title">
<div class="card-head"><h2 class="eyebrow" id="goals-title">Goals in motion</h2>
<a class="card-link" href="/timeline">${active.length} in progress →</a></div>
${
  active.length
    ? html`<ul class="list">${active.slice(0, 5).map((g) => goalRow(ctx, g))}</ul>`
    : html`<div class="empty"><p>No goals in progress yet.</p><a class="btn" href="/goals/new">Set a goal</a></div>`
}
</section>`;
}

function adminCard(ctx, summary) {
  const year = ctx.today.slice(0, 4);
  const segments = [];
  for (let i = 0; i < summary.done; i++) segments.push('done');
  for (let i = 0; i < summary.overdue; i++) segments.push('overdue');
  for (let i = 0; i < summary.total - summary.done - summary.overdue; i++) segments.push('');
  const label = `${summary.done} done, ${summary.overdue} overdue, ${summary.total - summary.done - summary.overdue} still to come or missed`;
  return html`<section class="card tight col-1" aria-labelledby="admin-title">
<div class="card-head"><h2 class="eyebrow" id="admin-title">Yearly life admin</h2><span class="small muted">${year}</span></div>
${
  summary.total
    ? html`<p class="figure lg">${summary.done} of ${summary.total} <span class="small muted">done</span></p>
${
  summary.total <= 40
    ? html`<div class="segments" role="img" aria-label="${label}">${segments.map((s) => html`<span class="${s}"></span>`)}</div>`
    : bar(summary.done / summary.total, '', label)
}
<div class="key">
<span><i class="sw sm blue" aria-hidden="true"></i>${summary.done} done</span>
${summary.overdue > 0 && html`<span><i class="sw sm orange" aria-hidden="true"></i>${summary.overdue} overdue</span>`}
<span><i class="sw sm empty" aria-hidden="true"></i>${summary.total - summary.done - summary.overdue} to go</span>
</div>
<ul class="list">${summary.categories.map(
        (c) => html`<li class="split"><span>${c.name}</span><span class="strong num">${c.done} of ${c.total}</span></li>`,
      )}</ul>`
    : html`<div class="empty"><p>Track the once-or-twice-a-year things here: checkups, taxes, filters.</p><a class="btn" href="/checklists/new">Add a recurring item</a></div>`
}
</section>`;
}

export function overviewPage(ctx, { empty, finance, goals, soon, overdue, summary }) {
  const body = html`${pageHead({
    kicker: fmtDate(ctx.today, 'long'),
    title: 'Center yourself on who matters most.',
    actions: html`<a class="btn" href="/goals/new">Add a goal</a><a class="btn primary" href="/wealth/update">Update balances</a>`,
  })}
${
  empty
    ? welcome()
    : html`<div class="row">${netWorthCard(ctx, finance)}${dueCard(ctx, soon, overdue)}</div>
${nextTwelve(ctx, goals)}
<div class="row">${goalsCard(ctx, goals)}${adminCard(ctx, summary)}</div>`
}`;
  return layout(ctx, { title: 'Overview', active: 'overview', body });
}
