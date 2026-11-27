import { MONTHS, daysBetween, fmtDate, relative } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { currencySymbol, editable } from '../lib/money.js';
import { amountText, dateText, paceSentence, perMonthText, progressText } from './goal-text.js';
import { layout, pageHead } from './layout.js';
import { CHECK_SVG, pct, pill } from './ui.js';

export const TIMELINE_RANGES = [
  { id: '1y', label: '1Y' },
  { id: '3y', label: '3Y' },
  { id: '6y', label: '6Y' },
  { id: 'all', label: 'All' },
];

// The visible window, as whole calendar years (or this year's months for 1Y).
export function timelineWindow(range, today, goals) {
  const year = Number(today.slice(0, 4));
  let from = year - 1;
  let to = year + 5;
  if (range === '1y') [from, to] = [year, year + 1];
  if (range === '3y') [from, to] = [year - 1, year + 2];
  if (range === 'all' && goals.length) {
    from = Math.min(year, ...goals.map((g) => Number(g.start_date.slice(0, 4))));
    to = Math.max(year + 1, ...goals.map((g) => Number(g.target_date.slice(0, 4)) + 1));
  }
  const start = `${from}-01-01`;
  const end = `${to}-01-01`;
  const ticks =
    range === '1y'
      ? MONTHS.map((m, i) => ({ label: m, current: i + 1 === Number(today.slice(5, 7)) }))
      : Array.from({ length: to - from }, (_, i) => ({ label: String(from + i), current: from + i === year }));
  const total = daysBetween(start, end);
  const at = (date) => (daysBetween(start, date) / total) * 100;
  return { start, end, ticks, at };
}

function link(params, changes) {
  const q = new URLSearchParams(params);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === undefined || v === '') q.delete(k);
    else q.set(k, v);
  }
  const s = q.toString();
  return `/timeline${s ? `?${s}` : ''}`;
}

function barClass(g) {
  if (g.status === 'done') return 'done';
  if (g.status === 'planned') return 'planned';
  if (g.pace === 'behind') return 'behind';
  if (g.progress === null) return 'open';
  return '';
}

function caption(ctx, g) {
  if (g.status === 'done') return `Done ${fmtDate(g.done_on, 'month')}`;
  if (g.status === 'planned') return `Starts ${fmtDate(g.start_date, 'month')}`;
  return progressText(ctx, g) || `Due ${fmtDate(g.target_date, 'month')}`;
}

function goalRow(ctx, g, win, { selectedId, params }) {
  const left = Math.max(0, win.at(g.start_date));
  const right = Math.min(100, win.at(g.target_date));
  const visible = right > 0 && left < 100 && right > left;
  const endVisible = win.at(g.target_date) <= 100 && win.at(g.target_date) >= 0;
  const cls = barClass(g);
  const isSelected = g.id === selectedId;
  const flip = left > 70;
  const fill = g.status === 'done' ? 0 : g.progress ?? 0;
  const label = `${fmtDate(g.start_date, 'month')} to ${fmtDate(g.target_date, 'month')}${g.progress !== null && g.status === 'active' ? `, ${Math.round(g.progress * 100)} percent of the way` : ''}, ${g.pace}`;
  return html`<div class="tl-row${isSelected ? ' selected on-tint' : ''}">
<a class="tl-label" href="${link(params, { goal: g.id })}"${isSelected ? html` aria-current="true"` : ''}>
<span class="info"><span class="t">${g.title}</span><span class="s">${dateText(g)}</span></span>${pill(g.pace)}</a>
<div class="tl-track">
${
  visible
    ? html`<span class="tl-caption${flip ? ' flip' : ''}" style="left: ${flip ? right : left}%">${caption(ctx, g)}</span>
<div class="tl-bar ${cls}" role="img" aria-label="${label}" style="left: ${left}%; width: ${right - left}%">
${fill > 0 && html`<div class="fill" style="width: ${pct(fill)}"></div>`}
${endVisible && html`<span class="tl-end">${g.status === 'done' && CHECK_SVG}</span>`}
</div>`
    : html`<span class="tl-caption" style="left: 1%">Outside this range</span>`
}
</div>
</div>`;
}

function detail(ctx, g, accounts) {
  const linked =
    g.measure !== 'money' || g.source === 'manual'
      ? 'Updated by hand'
      : g.source === 'networth'
        ? 'Your net worth'
        : (accounts.get(g.account_id)?.name ?? 'A deleted account');
  const showPace = g.status === 'active' && g.progress !== null;
  const markAt = Math.round(g.expected * 1000) / 10;
  const manual = g.measure === 'count' || (g.measure === 'money' && g.source === 'manual');
  const unitHint = g.measure === 'money' ? currencySymbol(ctx.currency) : '';
  return html`<section class="card col-3" aria-labelledby="sel-title">
<div class="card-head"><h2 class="eyebrow">Selected goal · ${g.area}</h2>
<div class="actions"><a class="btn compact" href="/goals/${g.id}/edit">Edit goal</a>
<form method="post" action="/goals/${g.id}/done" data-keep-scroll class="inline-form"><input type="hidden" name="return_to" value="/timeline?goal=${g.id}">
<button class="btn compact" type="submit">${g.status === 'done' ? 'Reopen' : 'Mark as done'}</button></form></div></div>
<div class="badges" style="align-items: center; gap: 8px 12px"><h3 class="heading" id="sel-title">${g.title}</h3>${pill(g.pace)}</div>
${
  g.measure !== 'none'
    ? html`<p class="badges" style="align-items: baseline; gap: 10px">
<span class="figure" style="font-size: 40px">${amountText(ctx, g, g.paydown ? g.remaining : g.current)}</span>
<span class="muted">${g.paydown ? `left of ${amountText(ctx, g, g.start_value)}` : `of ${amountText(ctx, g, g.target_value)}`}</span></p>`
    : html`<p class="muted">${g.status === 'planned' ? `Starts ${fmtDate(g.start_date)}` : `${fmtDate(g.start_date)} to ${fmtDate(g.target_date)}`}</p>`
}
${
  g.progress !== null &&
  html`<div class="field" style="gap: 8px">
${showPace && html`<div class="pace-label" aria-hidden="true"><span style="left: ${markAt}%">Today's pace</span></div>`}
<div class="pace-track${g.pace === 'behind' ? ' behind' : ''}" role="img" aria-label="${Math.round(g.progress * 100)} percent of the way${showPace ? `. Today's pace would be ${Math.round(g.expected * 100)} percent.` : ''}">
<div class="fill" style="width: ${pct(g.progress)}"></div>
${showPace && html`<span class="mark" style="left: ${markAt}%"></span>`}
</div>
<div class="split tiny muted" style="padding: 4px 0 0"><span>${fmtDate(g.start_date, 'month')} · ${amountText(ctx, g, g.start_value)}</span>
<span>${fmtDate(g.target_date)} · ${amountText(ctx, g, g.target_value)}</span></div>
</div>`
}
${paceSentence(ctx, g) && html`<p>${paceSentence(ctx, g)}</p>`}
${
  manual &&
  g.status !== 'done' &&
  html`<form method="post" action="/goals/${g.id}/progress" class="form-actions" data-keep-scroll>
<input type="hidden" name="return_to" value="/timeline?goal=${g.id}">
<label class="visually-hidden" for="progress-${g.id}">Current ${g.measure === 'money' ? 'amount' : g.unit || 'count'}</label>
<div class="affix" style="flex: 0 1 200px">${unitHint && html`<span aria-hidden="true">${unitHint}</span>`}
<input class="input" id="progress-${g.id}" name="current" inputmode="decimal" value="${editable(g.current)}"></div>
<button class="btn" type="submit">Update progress</button></form>`
}
<dl class="facts">
<div><dt>Target date</dt><dd>${fmtDate(g.target_date)}</dd></div>
<div><dt>${g.status === 'planned' ? 'Starts' : 'Started'}</dt><dd>${fmtDate(g.start_date)}</dd></div>
${g.measure === 'money' && html`<div><dt>Tracks</dt><dd>${linked}</dd></div>`}
${g.measure !== 'none' && g.status !== 'done' && html`<div><dt>Left to go</dt><dd>${amountText(ctx, g, g.remaining)}</dd></div>`}
${perMonthText(ctx, g) && html`<div><dt>To finish on time</dt><dd>${perMonthText(ctx, g).replace(/^./, (c) => c.toUpperCase())}</dd></div>`}
${g.status === 'done' && html`<div><dt>Finished</dt><dd>${fmtDate(g.done_on)}</dd></div>`}
</dl>
${g.notes && html`<p class="muted text-pretty" style="white-space: pre-line">${g.notes}</p>`}
</section>`;
}

function comingUp(ctx, goals) {
  const next = goals
    .filter((g) => g.status !== 'done' && g.target_date >= ctx.today)
    .sort((a, b) => a.target_date.localeCompare(b.target_date))
    .slice(0, 5);
  return html`<section class="card tight col-1" style="flex: 2 1 340px" aria-labelledby="next-title">
<div class="card-head"><h2 class="eyebrow" id="next-title">Coming up</h2><span class="small muted">Next ${next.length} target date${next.length === 1 ? '' : 's'}</span></div>
${
  next.length
    ? html`<ol class="steps">${next.map(
        (g) => html`<li><div class="rail" aria-hidden="true"><span class="k-ring${g.pace === 'behind' ? ' behind' : ''}"></span><i></i></div>
<div class="info"><a href="/timeline?goal=${g.id}">${g.title}</a>
<span class="s">${fmtDate(g.target_date)}${g.pace === 'behind' && perMonthText(ctx, g) ? ` · behind, ${perMonthText(ctx, g)}` : ''}</span></div>
<span class="when">${relative(ctx.today, g.target_date)}</span></li>`,
      )}</ol>`
    : html`<p class="muted">No upcoming target dates.</p>`
}
</section>`;
}

export function timelinePage(ctx, { goals, areas, filter, range, selected, accounts }) {
  const shown = filter ? goals.filter((g) => g.area === filter) : goals;
  const win = timelineWindow(range, ctx.today, shown);
  const todayAt = win.at(ctx.today);
  const todayVisible = todayAt >= 0 && todayAt <= 100;
  const params = { ...(filter && { area: filter }), ...(range !== '6y' && { range }) };
  const counts = {
    active: goals.filter((g) => g.status === 'active').length,
    planned: goals.filter((g) => g.status === 'planned').length,
    done: goals.filter((g) => g.status === 'done').length,
  };
  const groups = areas.map((a) => ({ area: a, goals: shown.filter((g) => g.area === a) })).filter((x) => x.goals.length);
  const style = `--today: ${todayVisible ? todayAt : -10}%; --tick: ${100 / win.ticks.length}%`;

  const body = html`${pageHead({
    kicker: goals.length
      ? `${goals.length} goal${goals.length === 1 ? '' : 's'} · ${counts.active} in progress · ${counts.planned} planned · ${counts.done} done`
      : 'Goals with a start and a finish',
    title: 'Timeline',
    actions: html`<a class="btn primary" href="/goals/new">New goal</a>`,
  })}
${
  goals.length
    ? html`<div class="toolbar">
<nav class="chips" aria-label="Filter by area">
<a href="${link(params, { area: null, goal: null })}" aria-current="${!filter ? 'true' : 'false'}">All</a>
${areas
  .filter((a) => goals.some((g) => g.area === a))
  .map((a) => html`<a href="${link(params, { area: a, goal: null })}" aria-current="${filter === a ? 'true' : 'false'}">${a}</a>`)}
</nav>
<nav class="seg" aria-label="Time range">${TIMELINE_RANGES.map(
        (r) => html`<a href="${link({ ...params, ...(selected && { goal: selected.id }) }, { range: r.id === '6y' ? null : r.id })}" aria-current="${r.id === range ? 'true' : 'false'}">${r.label}</a>`,
      )}</nav>
</div>
<section class="card" style="padding: 24px 28px" aria-label="Goals on a timeline">
<div class="tl"><div class="tl-inner" style="${style}">
<div class="tl-row head"><div class="tl-label" aria-hidden="true"></div>
<div class="tl-track"><div class="tl-ticks" style="grid-template-columns: repeat(${win.ticks.length}, minmax(0, 1fr))" aria-hidden="true">
${win.ticks.map((t) => html`<span class="${t.current ? 'current' : ''}">${t.label}</span>`)}</div>
${todayVisible && html`<span class="tl-today">Today · ${fmtDate(ctx.today, 'short')}</span>`}</div></div>
${groups.map(
  (gr) => html`<div class="tl-row group"><div class="tl-label"><h2 class="eyebrow dark">${gr.area}</h2>
<span class="tiny muted">${gr.goals.length} goal${gr.goals.length === 1 ? '' : 's'}</span></div><div class="tl-track"></div></div>
${gr.goals.map((g) => goalRow(ctx, g, win, { selectedId: selected?.id, params }))}`,
)}
</div></div>
<div class="legend">
<span><i class="k-bar" aria-hidden="true"></i>Progress since the start</span>
<span><i class="k-ring" aria-hidden="true"></i>Target date</span>
<span><i class="k-bar behind" aria-hidden="true"></i>Behind pace</span>
<span><i class="k-bar planned" aria-hidden="true"></i>Planned</span>
<span><i class="k-bar done" aria-hidden="true"></i>Done</span>
<span class="note">A fill that reaches past the Today line is ahead of pace.</span>
</div>
</section>
<div class="row">${selected && detail(ctx, selected, accounts)}${comingUp(ctx, goals)}</div>`
    : html`<section class="card"><div class="empty"><h2 class="heading">Set your first goal</h2>
<p>A goal has a start, a target date and, if you like, a number to hit: an amount to save, a debt to pay off, or a count like courses or training weeks. Progress is measured against the calendar, so you always know if you're ahead.</p>
<a class="btn primary" href="/goals/new">New goal</a></div></section>`
}`;
  return layout(ctx, { title: 'Timeline', active: 'timeline', body });
}
