import { CATEGORIES, INTERVALS, dueDate, intervalLabel } from '../domain/checklists.js';
import { MONTHS, MONTHS_LONG, fmtDate, fmtMonth } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { checkRow, overdueCallout } from './checklist-bits.js';
import { layout, pageHead } from './layout.js';
import { bar, errorsBox, icon, returnField, selected } from './ui.js';

const STATE_WORDS = {
  done: 'done',
  upcoming: 'coming up',
  overdue: 'overdue',
  missed: 'missed',
};

function tiles(month, overdueCount, summary) {
  const left = month.total - month.doneCount;
  return html`<div class="row">
<section class="card tile col-1" style="flex-basis: 220px"><h2 class="eyebrow">Left this month</h2>
<p class="figure lg">${left}</p><p class="small muted">${month.doneCount} of ${month.total} done in ${MONTHS_LONG[Number(month.period.slice(5, 7)) - 1]}</p></section>
<section class="card tile col-1" style="flex-basis: 220px"><h2 class="eyebrow">Overdue</h2>
<p class="figure lg">${overdueCount}</p><p class="small muted">${overdueCount ? 'Clear these first' : 'Nothing is late'}</p></section>
<section class="card tile col-1" style="flex-basis: 220px"><h2 class="eyebrow">Yearly items done</h2>
<p class="figure lg">${summary.done} of ${summary.total}</p>${summary.total > 0 && bar(summary.done / summary.total, '', `${summary.done} of ${summary.total} done`)}</section>
</div>`;
}

function monthCard(ctx, month) {
  const name = MONTHS_LONG[Number(month.period.slice(5, 7)) - 1];
  return html`<section class="card col-1" style="flex: 1 1 340px; gap: 20px" aria-labelledby="month-title">
<div class="field" style="gap: 10px">
<div class="split" style="padding: 0; align-items: baseline"><h2 class="heading" id="month-title">${name}</h2>
<span class="small muted">${month.doneCount} of ${month.total} done</span></div>
${month.total > 0 && bar(month.doneCount / month.total, '', `${month.doneCount} of ${month.total} done`)}
</div>
${month.monthly.length > 0 && html`<div class="field"><h3 class="eyebrow">Every month</h3><ul>${month.monthly.map((o) => checkRow(ctx, o, { showInterval: false }))}</ul></div>`}
${month.others.length > 0 && html`<div class="field"><h3 class="eyebrow">Also due in ${name}</h3><ul>${month.others.map((o) => checkRow(ctx, o))}</ul></div>`}
${month.carried.length > 0 && html`<div class="field"><h3 class="eyebrow">Overdue</h3>${month.carried.map((o) => overdueCallout(ctx, o))}</div>`}
${month.total === 0 && month.carried.length === 0 && html`<p class="muted">Nothing on the list this month.</p>`}
<a class="btn dashed mt-auto" href="/checklists/new">Add a recurring item</a>
</section>`;
}

function cell(ctx, list, item, period) {
  const state = list.state(item, period);
  if (state === 'none') return html`<span class="occ" aria-hidden="true"></span>`;
  const what = `${item.title}, ${fmtMonth(period)}`;
  const action = state === 'done' ? 'mark as not done' : 'mark as done';
  return html`<form method="post" action="/checklists/${item.id}/toggle" data-keep-scroll>
<input type="hidden" name="period" value="${period}">${returnField(ctx)}
<button class="occ-btn" type="submit" aria-label="${what}: ${STATE_WORDS[state]}. Select to ${action}." title="${fmtDate(dueDate(item, period), 'weekday')}: ${STATE_WORDS[state]}">
<span class="occ ${state}"></span></button></form>`;
}

function yearCard(ctx, list, year, summary) {
  const items = list.items.filter((i) => i.every_months !== 1);
  const cats = [...new Set(items.map((i) => i.category))].sort((a, b) => {
    const ia = CATEGORIES.indexOf(a);
    const ib = CATEGORIES.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });
  const thisYear = Number(ctx.today.slice(0, 4));
  const nowCol = year === thisYear ? Number(ctx.today.slice(5, 7)) - 1 : null;
  const stats = new Map(summary.categories.map((c) => [c.name, c]));
  const missed = summary.missed > 0;
  return html`<section class="card col-2" style="flex: 2.4 1 600px; gap: 12px" aria-labelledby="year-title">
<div class="toolbar">
<div class="badges" style="align-items: center; gap: 4px">
<a class="icon-btn" href="/checklists?year=${year - 1}" aria-label="Show ${year - 1}">${icon('left')}</a>
<h2 class="heading" id="year-title">${year} at a glance</h2>
<a class="icon-btn" href="/checklists?year=${year + 1}" aria-label="Show ${year + 1}">${icon('right')}</a>
${year !== thisYear && html`<a class="card-link" href="/checklists">Back to ${thisYear}</a>`}
</div>
<div class="key">
<span><span class="occ done sm" aria-hidden="true"></span>Done</span>
<span><span class="occ upcoming sm" aria-hidden="true"></span>Coming up</span>
<span><span class="occ overdue sm" aria-hidden="true"></span>Overdue</span>
${missed && html`<span><span class="occ missed sm" aria-hidden="true"></span>Missed</span>`}
</div>
</div>
${
  items.length
    ? html`<div class="yg"><div class="yg-inner">
${nowCol !== null && html`<div class="yg-now" style="--col: ${nowCol}" aria-hidden="true"></div>`}
<div class="yg-row head" aria-hidden="true"><span></span>${MONTHS.map((m, i) => html`<span class="${i === nowCol ? 'now' : ''}">${m}</span>`)}</div>
${cats.map((cat) => {
  const s = stats.get(cat);
  return html`<div class="yg-group"><h3 class="eyebrow dark">${cat}</h3>
${s && html`<span class="tiny muted">${s.done} of ${s.total} done${s.overdue ? ` · ${s.overdue} overdue` : ''}</span>`}</div>
${items
  .filter((i) => i.category === cat)
  .map(
    (item) => html`<div class="yg-row">
<div class="yg-name"><a href="/checklists/${item.id}">${item.title}</a><span class="tiny muted">${intervalLabel(item.every_months)}</span></div>
${MONTHS.map((_, m) => cell(ctx, list, item, `${year}-${String(m + 1).padStart(2, '0')}`))}
</div>`,
  )}`;
})}
</div></div>
<p class="tiny muted">Monthly items are in the list on the left. Select a circle to mark that month done or not done.</p>`
    : html`<div class="empty"><p>Items that come around every few months or once a year show up here: checkups, taxes, filters, registrations.</p>
<a class="btn" href="/checklists/new?every=12">Add a yearly item</a></div>`
}
</section>`;
}

export function checklistsPage(ctx, { list, month, overdue, summary, year, yearSummary }) {
  const body = html`${pageHead({
    kicker: 'The recurring stuff, monthly and yearly',
    title: 'Checklists',
    actions: html`<a class="btn primary" href="/checklists/new">New item</a>`,
  })}
${
  list.items.length
    ? html`${tiles(month, overdue.length, summary)}
<div class="row">${monthCard(ctx, month)}${yearCard(ctx, list, year, yearSummary)}</div>`
    : html`<section class="card"><div class="empty"><h2 class="heading">Nothing recurring yet</h2>
<p>Add the things that come around again: paying the card, backing up, the dentist every six months, taxes in April. Each month's list builds itself, and anything late gets flagged.</p>
<a class="btn primary" href="/checklists/new">Add a recurring item</a></div></section>`
}`;
  return layout(ctx, { title: 'Checklists', active: 'checklists', body });
}

// ---------- Item form ----------

export function itemFormPage(ctx, { item, values: v, errors, categories, history }) {
  const isNew = !item;
  const body = html`${pageHead({ kicker: html`<a href="/checklists">← Checklists</a>`, title: isNew ? 'New recurring item' : item.title })}
<form class="card form" method="post" action="${isNew ? '/checklists' : `/checklists/${item.id}`}">
${errorsBox(errors)}
<div class="field"><label for="title">What needs doing?</label>
<input class="input" id="title" name="title" value="${v.title}" maxlength="120" required${isNew ? ' autofocus' : ''} placeholder="Dentist cleaning"></div>
<div class="fields">
<div class="field"><label for="category">Category</label>
<input class="input" id="category" name="category" value="${v.category}" maxlength="40" list="categories" required>
<datalist id="categories">${categories.map((c) => html`<option value="${c}"></option>`)}</datalist></div>
<div class="field"><label for="every_months">Repeats</label>
<select class="input select" id="every_months" name="every_months">${INTERVALS.map(
    (i) => html`<option value="${i.months}"${selected(String(i.months) === String(v.every_months))}>${i.label}</option>`,
  )}</select></div>
</div>
<div class="fields">
<div class="field" data-show-when="every_months=2,every_months=3,every_months=4,every_months=6,every_months=12">
<label for="anchor_month">Due in</label>
<select class="input select" id="anchor_month" name="anchor_month">${MONTHS_LONG.map(
    (m, i) => html`<option value="${i + 1}"${selected(String(i + 1) === String(v.anchor_month))}>${m}</option>`,
  )}</select>
<p class="hint">For repeats within a year, pick any one of the months it's due.</p></div>
<div class="field"><label for="due_day">Day of the month</label>
<input class="input" id="due_day" name="due_day" inputmode="numeric" value="${v.due_day}" placeholder="End of month">
<p class="hint">Leave blank for the end of the month.</p></div>
</div>
<div class="field"><label for="notes">Notes <span class="muted">(optional)</span></label>
<textarea class="textarea" id="notes" name="notes" maxlength="2000" placeholder="Phone number, account, what to bring">${v.notes}</textarea></div>
<div class="form-actions"><button class="btn primary" type="submit">${isNew ? 'Add item' : 'Save changes'}</button>
<a class="btn" href="/checklists">Cancel</a></div>
</form>
${
  !isNew &&
  html`<section class="card tight"><h2 class="eyebrow">Recent completions</h2>
${
  history.length
    ? html`<table class="table"><thead><tr><th>For</th><th class="r">Done on</th></tr></thead>
<tbody>${history.map((h) => html`<tr><td>${fmtMonth(h.period, 'monthLong')}</td><td class="r">${fmtDate(h.done_on)}</td></tr>`)}</tbody></table>`
    : html`<p class="muted">Not done yet.</p>`
}</section>
<section class="card tight danger-zone"><h2 class="eyebrow">Delete</h2>
<p class="muted">Deleting removes the item and its history.</p>
<form method="post" action="/checklists/${item.id}/delete" class="form-actions" data-confirm="Delete “${item.title}” and its history? This can't be undone.">
<button class="btn danger" type="submit">Delete item</button></form></section>`
}`;
  return layout(ctx, { title: isNew ? 'New item' : item.title, active: 'checklists', body, narrow: true });
}
