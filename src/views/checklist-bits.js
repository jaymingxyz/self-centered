import { intervalLabel } from '../domain/checklists.js';
import { MONTHS_LONG, fmtDate } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { CHECK_SVG, hidden, returnField } from './ui.js';

function dueText(o) {
  const date = fmtDate(o.due, 'weekday');
  return o.item.due_day == null ? `By ${date}` : date;
}

export function wasDue(ctx, o) {
  if (o.period === ctx.today.slice(0, 7)) return `Was due ${fmtDate(o.due, 'weekday')}`;
  const [y, m] = o.period.split('-').map(Number);
  return `Was due in ${MONTHS_LONG[m - 1]}${String(y) !== ctx.today.slice(0, 4) ? ` ${y}` : ''}`;
}

function toggleForm(ctx, o, button) {
  return html`<form method="post" action="/checklists/${o.item.id}/toggle" data-keep-scroll>
${hidden('period', o.period)}${returnField(ctx)}${button}</form>`;
}

export function checkRow(ctx, o, { showInterval = true } = {}) {
  const done = o.state === 'done';
  const late = o.state === 'overdue' || o.state === 'missed';
  const what = `${o.item.title}, ${fmtDate(o.due, 'month')}`;
  let sub;
  if (done) sub = `Done ${fmtDate(o.doneOn, 'short')}`;
  else if (late) sub = html`<span class="late">${wasDue(ctx, o)}</span>`;
  else sub = dueText(o);
  return html`<li class="check-row${done ? ' done' : ''}">
${toggleForm(
  ctx,
  o,
  html`<button class="check" type="submit" aria-pressed="${done ? 'true' : 'false'}" aria-label="${done ? `Mark ${what} as not done` : `Mark ${what} as done`}"><span class="box">${CHECK_SVG}</span></button>`,
)}
<div class="text"><a href="/checklists/${o.item.id}">${o.item.title}</a>
<span class="s">${sub}${showInterval && !done && html` · ${intervalLabel(o.item.every_months).toLowerCase()}`}</span></div>
</li>`;
}

export function overdueCallout(ctx, o) {
  return html`<div class="callout">
<span class="dot" aria-hidden="true"></span>
<div class="text"><a class="t" href="/checklists/${o.item.id}">${o.item.title} is overdue</a>
<span class="s">${wasDue(ctx, o)} · ${intervalLabel(o.item.every_months).toLowerCase()}</span></div>
${toggleForm(ctx, o, html`<button class="btn outline compact" type="submit">Mark done</button>`)}
</div>`;
}
