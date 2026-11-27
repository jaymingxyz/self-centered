import { ASSET_CATEGORIES, categoryLabel } from '../domain/finance.js';
import { fmtDate, fmtMonth } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { currencySymbol, editable } from '../lib/money.js';
import { lineChart } from './charts.js';
import { layout, pageHead } from './layout.js';
import { change, checked, delta, errorsBox, hidden, selected } from './ui.js';

export const RANGES = [
  { id: '6m', label: '6M', points: 7, title: 'last 6 months' },
  { id: '1y', label: '1Y', points: 13, title: 'last 12 months' },
  { id: '3y', label: '3Y', points: 37, title: 'last 3 years' },
  { id: 'all', label: 'All', points: Infinity, title: 'all time' },
];

function netWorthSection(ctx, finance, range) {
  const { totals, changes } = finance;
  const r = RANGES.find((x) => x.id === range) ?? RANGES[1];
  const series = finance.series.slice(-r.points);
  const scale = Math.max(totals.own, totals.owe, 1);
  return html`<section class="card" aria-labelledby="nw-title">
<div class="row">
<div class="field" style="flex: 1 1 280px; gap: 14px">
<h2 class="eyebrow" id="nw-title">Net worth</h2>
<p class="figure xl">${ctx.money(totals.net)}</p>
<div class="badges">
${changes.month && delta(changes.month.amount, `${ctx.money(Math.abs(changes.month.amount))} this month`)}
${changes.year &&
delta(
  changes.year.amount,
  `${ctx.money(Math.abs(changes.year.amount))} ${changes.year.since ? `since ${fmtMonth(changes.year.since)}` : 'this year'}${changes.year.pct !== null ? `, ${changes.year.amount >= 0 ? 'up' : 'down'} ${Math.abs(changes.year.pct * 100).toFixed(1)}%` : ''}`,
)}
</div>
<div class="own-owe">
<div><div class="split small" style="padding: 0"><span class="muted">You own</span><span class="strong num">${ctx.money(totals.own)}</span></div>
<div class="bar-fill" style="width: ${(totals.own / scale) * 100}%" aria-hidden="true"></div></div>
<div><div class="split small" style="padding: 0"><span class="muted">You owe</span><span class="strong num">${ctx.money(totals.owe)}</span></div>
<div class="bar-fill owe" style="width: ${(totals.owe / scale) * 100}%" aria-hidden="true"></div></div>
</div>
</div>
<div class="field" style="flex: 3 1 480px; gap: 20px">
<div class="toolbar"><h2 class="strong" style="font-size: 15px">Net worth, ${r.title}</h2>
<nav class="seg" aria-label="Chart range">${RANGES.map(
    (x) => html`<a href="/wealth?range=${x.id}" aria-current="${x.id === r.id ? 'true' : 'false'}">${x.label}</a>`,
  )}</nav></div>
${series.length > 1 ? lineChart(ctx, series) : html`<p class="chart-empty">The chart starts once you have balances from two different months.</p>`}
</div>
</div>
</section>`;
}

function ledgerRow(ctx, a, { indent = false, liability = false } = {}) {
  return html`<li class="ledger-row${indent ? ' indent' : ''}">
<div class="name"><a href="/accounts/${a.id}">${a.name}</a>${a.note && html`<span class="s">${a.note}</span>`}</div>
<span class="c-change">${change(ctx, a.monthChange, { liability })}</span>
<span class="c-amount">${ctx.money(a.balance)}</span>
</li>`;
}

function assetsCard(ctx, finance) {
  const { groups, totals } = finance;
  return html`<section class="card col-3" aria-labelledby="own-title">
<div class="card-head end"><div><h2 class="eyebrow" id="own-title">What you own</h2><p class="figure md">${ctx.money(totals.own)}</p></div>
${totals.ownChange !== null && totals.ownChange !== 0 && delta(totals.ownChange, `${ctx.money(Math.abs(totals.ownChange))} this month`)}</div>
${
  groups.length
    ? html`${
        totals.own > 0 &&
        html`<div class="stack" role="img" aria-label="Assets by type: ${groups.map((g) => `${g.label} ${Math.round((g.total / totals.own) * 100)} percent`).join(', ')}">
${groups.map((g) => html`<span class="cat-${g.id}" style="flex: ${Math.max(g.total, 0)} 1 0"></span>`)}</div>`
      }
<div>
<div class="ledger-head" aria-hidden="true"><span style="flex: 1">Account</span><span class="c-change">This month</span><span class="c-amount">Balance</span></div>
${groups.map(
  (g) => html`<div class="ledger-group"><i class="sw cat-${g.id}" aria-hidden="true"></i><h3>${g.label}</h3>
<span class="small muted">${totals.own > 0 ? Math.round((g.total / totals.own) * 100) : 0}% of assets</span><span class="total">${ctx.money(g.total)}</span></div>
<ul>${g.accounts.map((a) => ledgerRow(ctx, a, { indent: true }))}</ul>`,
)}
</div>`
    : html`<div class="empty"><p>Add bank accounts, investments and property to see what you own.</p></div>`
}
<a class="btn dashed" href="/accounts/new?kind=asset">Add an asset</a>
</section>`;
}

function liabilitiesCard(ctx, finance) {
  const { liabilities, totals } = finance;
  return html`<section class="card" aria-labelledby="owe-title">
<div class="card-head end"><div><h2 class="eyebrow" id="owe-title">What you owe</h2><p class="figure md">${ctx.money(totals.owe)}</p></div>
${totals.oweChange !== null && totals.oweChange !== 0 && delta(totals.oweChange, totals.oweChange < 0 ? `${ctx.money(-totals.oweChange)} paid down` : `${ctx.money(totals.oweChange)} more owed`, { good: totals.oweChange < 0 })}</div>
${
  liabilities.length
    ? html`<div><div class="ledger-head" aria-hidden="true"><span style="flex: 1">Debt</span><span class="c-change">This month</span><span class="c-amount">Balance</span></div>
<ul>${liabilities.map((a) => ledgerRow(ctx, a, { liability: true }))}</ul></div>`
    : html`<p class="muted">No debts recorded.</p>`
}
<a class="btn dashed" href="/accounts/new?kind=liability">Add a debt</a>
</section>`;
}

function snapshotsCard(ctx, finance) {
  const rows = finance.series.slice(-7);
  const shown = rows.slice(1).reverse();
  return html`<section class="card tight" aria-labelledby="snap-title">
<div class="card-head"><h2 class="eyebrow" id="snap-title">Monthly snapshots</h2><span class="small muted">Month-end totals</span></div>
${
  shown.length
    ? html`<table class="table"><thead><tr><th>Month</th><th class="r">Net worth</th><th class="r">Change</th></tr></thead>
<tbody>${shown.map((p, i) => {
        const prev = rows[rows.length - 2 - i];
        const diff = p.net - prev.net;
        return html`<tr><td class="${i === 0 ? 'strong' : ''}">${fmtMonth(p.month)}</td><td class="r${i === 0 ? ' strong' : ''}">${ctx.money(p.net)}</td>
<td class="r small muted">${change(ctx, diff)}</td></tr>`;
      })}</tbody></table>`
    : html`<p class="muted">Snapshots build up as you update balances each month.</p>`
}
</section>`;
}

function closedSection(ctx, finance) {
  if (!finance.closed.length) return '';
  return html`<details class="card tight">
<summary class="strong">Closed accounts (${finance.closed.length})</summary>
<ul>${finance.closed.map(
    (a) => html`<li class="ledger-row closed"><div class="name"><a href="/accounts/${a.id}">${a.name}</a>
<span class="s">${a.kind === 'asset' ? categoryLabel(a.category) : 'Debt'}</span></div></li>`,
  )}</ul>
</details>`;
}

export function wealthPage(ctx, { finance, range }) {
  const due = finance.nextUpdate && finance.nextUpdate <= ctx.today;
  const kicker = finance.asOf
    ? html`Balances as of ${fmtDate(finance.asOf, 'short')} · ${due ? html`<span class="late">update due now</span>` : `next update due ${fmtDate(finance.nextUpdate, 'short')}`}`
    : 'No balances recorded yet';
  const body = html`${pageHead({
    kicker,
    title: 'Wealth',
    actions: html`<a class="btn" href="/accounts/new">Add an account</a>${finance.accounts.length > 0 && html`<a class="btn primary" href="/wealth/update">Update balances</a>`}`,
  })}
${
  finance.accounts.length
    ? html`${netWorthSection(ctx, finance, range)}
<div class="row">${assetsCard(ctx, finance)}<div class="col-stack col-1" style="flex: 2 1 360px">${liabilitiesCard(ctx, finance)}${snapshotsCard(ctx, finance)}</div></div>
${closedSection(ctx, finance)}`
    : html`<section class="card"><div class="empty"><h2 class="heading">Start with your accounts</h2>
<p>Add each bank account, investment, property and debt once with today's balance. After that, a quick monthly update keeps your net worth current.</p>
<a class="btn primary" href="/accounts/new">Add an account</a></div></section>`
}`;
  return layout(ctx, { title: 'Wealth', active: 'wealth', body });
}

// ---------- Update balances ----------

export function updateBalancesPage(ctx, { finance, asOf, values, errors }) {
  const symbol = currencySymbol(ctx.currency);
  const row = (a) => html`<div class="balance-row">
<div class="name"><label class="strong" for="bal-${a.id}">${a.name}</label>
<span class="s">${a.balanceDate ? `Last: ${ctx.money(a.balance)} on ${fmtDate(a.balanceDate, 'short')}` : 'No balance yet'}</span></div>
<div class="affix"><span aria-hidden="true">${symbol}</span><input class="input" id="bal-${a.id}" name="bal_${a.id}" inputmode="decimal" autocomplete="off" value="${values[a.id] ?? editable(a.balanceDate ? a.balance : null)}"></div>
</div>`;
  const body = html`${pageHead({ kicker: html`<a href="/wealth">← Wealth</a>`, title: 'Update balances' })}
<form class="card form" method="post" action="/wealth/update">
${errorsBox(errors)}
<p class="muted text-pretty">Type each balance as it stands today. Leave a field as it is if nothing changed; it's still recorded so this month's snapshot is complete. Enter debts as the amount you owe.</p>
<div class="field" style="max-width: 240px"><label for="as_of">Balances as of</label>
<input class="input" type="date" id="as_of" name="as_of" value="${asOf}" max="${ctx.today}" required></div>
${finance.groups.map((g) => html`<fieldset><legend>${g.label}</legend><div>${g.accounts.map(row)}</div></fieldset>`)}
${finance.liabilities.length > 0 && html`<fieldset><legend>Debts</legend><div>${finance.liabilities.map(row)}</div></fieldset>`}
<div class="form-actions"><button class="btn primary" type="submit">Save balances</button><a class="btn" href="/wealth">Cancel</a></div>
</form>`;
  return layout(ctx, { title: 'Update balances', active: 'wealth', body, narrow: true });
}

// ---------- Account forms ----------

function accountFields(ctx, v, { isNew }) {
  return html`<div class="field"><label for="name">Name</label>
<input class="input" id="name" name="name" value="${v.name}" maxlength="80" required autofocus placeholder="High-yield savings"></div>
<div class="field"><label for="note">Note <span class="muted">(optional)</span></label>
<input class="input" id="note" name="note" value="${v.note}" maxlength="120" placeholder="Emergency fund">
<p class="hint">Shows under the name.</p></div>
${
  isNew
    ? html`<fieldset><legend>Type</legend><div class="choices">
<label class="choice"><input type="radio" name="kind" value="asset"${checked(v.kind === 'asset')}> Something I own</label>
<label class="choice"><input type="radio" name="kind" value="liability"${checked(v.kind === 'liability')}> Something I owe</label>
</div></fieldset>`
    : hidden('kind', v.kind)
}
<div class="field" data-show-when="kind=asset"><label for="category">Category</label>
<select class="input select" id="category" name="category">${ASSET_CATEGORIES.map(
    (c) => html`<option value="${c.id}"${selected(v.category === c.id)}>${c.label}</option>`,
  )}</select></div>`;
}

export function newAccountPage(ctx, { values, errors }) {
  const symbol = currencySymbol(ctx.currency);
  const body = html`${pageHead({ kicker: html`<a href="/wealth">← Wealth</a>`, title: 'Add an account' })}
<form class="card form" method="post" action="/accounts">
${errorsBox(errors)}
${accountFields(ctx, values, { isNew: true })}
<div class="fields">
<div class="field"><label for="balance">Current balance</label>
<div class="affix"><span aria-hidden="true">${symbol}</span><input class="input" id="balance" name="balance" inputmode="decimal" value="${values.balance}"></div>
<p class="hint">For a debt, the amount you owe.</p></div>
<div class="field"><label for="as_of">As of</label><input class="input" type="date" id="as_of" name="as_of" value="${values.as_of}" max="${ctx.today}"></div>
</div>
<div class="form-actions"><button class="btn primary" type="submit">Add account</button><a class="btn" href="/wealth">Cancel</a></div>
</form>`;
  return layout(ctx, { title: 'Add an account', active: 'wealth', body, narrow: true });
}

export function accountPage(ctx, { account, values, errors }) {
  const history = [...account.history].reverse();
  const body = html`${pageHead({
    kicker: html`<a href="/wealth">← Wealth</a>`,
    title: account.name,
  })}
<form class="card form" method="post" action="/accounts/${account.id}">
<h2 class="eyebrow">Details</h2>
${errorsBox(errors)}
${accountFields(ctx, values, { isNew: false })}
<div class="form-actions"><button class="btn primary" type="submit">Save changes</button><a class="btn" href="/wealth">Cancel</a></div>
</form>
<section class="card tight" aria-labelledby="hist-title">
<div class="card-head"><h2 class="eyebrow" id="hist-title">Balance history</h2>${!account.closed && html`<a class="card-link" href="/wealth/update">Update balances →</a>`}</div>
${
  history.length
    ? html`<table class="table"><thead><tr><th>Date</th><th class="r">Balance</th><th class="r"><span class="visually-hidden">Remove</span></th></tr></thead>
<tbody>${history.map(
        (b) => html`<tr><td>${fmtDate(b.as_of)}</td><td class="r strong">${ctx.money(b.amount)}</td>
<td class="r"><form method="post" action="/balances/${b.id}/delete" data-confirm="Remove the ${fmtDate(b.as_of)} balance?" data-keep-scroll>
<button class="btn compact" type="submit" aria-label="Remove the ${fmtDate(b.as_of)} balance">Remove</button></form></td></tr>`,
      )}</tbody></table>`
    : html`<p class="muted">No balances recorded yet.</p>`
}
</section>
<section class="card tight danger-zone" aria-labelledby="dz-title">
<h2 class="eyebrow" id="dz-title">Close or delete</h2>
${
  account.closed
    ? html`<p class="muted">This account is closed. It keeps its history but no longer counts toward your net worth.</p>
<form method="post" action="/accounts/${account.id}/reopen" class="form-actions"><button class="btn" type="submit">Reopen account</button></form>`
    : html`<p class="muted text-pretty">Closing records a zero balance today, so past months keep their history and the account stops counting from now on. Use it when you sell, pay off or close something.</p>
<form method="post" action="/accounts/${account.id}/close" class="form-actions"><button class="btn" type="submit">Close account</button></form>`
}
<p class="muted text-pretty">Deleting removes the account and its whole balance history, which changes past net worth too.</p>
<form method="post" action="/accounts/${account.id}/delete" class="form-actions" data-confirm="Delete ${account.name} and all of its balance history? This can't be undone.">
<button class="btn danger" type="submit">Delete account</button></form>
</section>`;
  return layout(ctx, { title: account.name, active: 'wealth', body, narrow: true });
}
