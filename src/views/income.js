import { FREQUENCIES, KINDS, kindInfo, pieSlices } from '../domain/income.js';
import { html } from '../lib/html.js';
import { currencySymbol, fmtCount } from '../lib/money.js';
import { donut } from './charts.js';
import { layout, pageHead } from './layout.js';
import { bar, checked, errorsBox, selected } from './ui.js';

export const VIEWS = [
  { id: 'pre', label: 'Pre-tax' },
  { id: 'post', label: 'Post-tax' },
];

function pct(value, base) {
  if (!base) return '0%';
  const p = (value / base) * 100;
  return `${p < 10 && p > 0 ? p.toFixed(1) : Math.round(p)}%`;
}

function frequencyText(ctx, line) {
  if (line.frequency === 'percent') return `${fmtCount(line.amount)}% of gross pay`;
  if (line.frequency === 'monthly') return '';
  return `${ctx.money(line.amount)} ${FREQUENCIES.find((f) => f.id === line.frequency).label}`;
}

function breakdown(ctx, summary, view) {
  const pie = pieSlices(summary, view);
  const isPost = view === 'post';
  const centerValue = ctx.money(pie.total);
  const tip = (s) => `${s.label}: ${ctx.money(s.value)} a month, ${pct(s.value, pie.base)}`;
  const slices = pie.slices.map((s) => ({ ...s, tip: tip(s) }));
  const description = `${isPost ? 'Take-home pay' : 'Gross income'} of ${centerValue} a month: ${slices.map((s) => `${s.label} ${ctx.money(s.value)}`).join(', ')}`;
  return html`<section class="card" aria-labelledby="split-title">
<div class="row" style="align-items: center; gap: 28px 40px">
${
  pie.total > 0 || pie.slices.length
    ? donut(slices, { base: pie.base, centerValue, centerLabel: isPost ? 'take-home a month' : 'gross a month', description })
    : ''
}
<div class="breakdown">
<div class="card-head"><h2 class="eyebrow" id="split-title">${isPost ? 'Where your take-home pay goes' : 'Where your gross income goes'}</h2></div>
${
  pie.over > 0 &&
  html`<div class="callout" style="margin-bottom: 12px"><span class="dot" aria-hidden="true"></span>
<div class="text"><span class="t">You've planned ${ctx.money(pie.over)} more than you ${isPost ? 'take home' : 'earn'}</span>
<span class="s">The chart shares out your plans instead. Trim a line or add income to balance it.</span></div></div>`
}
<ul>
${slices.map(
  (s) => html`<li><i class="sw s-${s.id}" aria-hidden="true"></i><span>${s.label}</span>
<span class="amt">${ctx.money(s.value)}</span><span class="share">${pct(s.value, pie.base)}</span></li>`,
)}
<li class="total"><span></span><span>${isPost ? 'Take-home pay' : 'Gross income'}</span><span class="amt">${centerValue}</span><span class="share">${pie.total > 0 ? '100%' : ''}</span></li>
</ul>
<p class="small muted" style="padding-top: 12px">${
    isPost
      ? `That's ${ctx.money(summary.gross)} gross, less ${ctx.money(summary.taxes)} in taxes and ${ctx.money(summary.pretax)} in pre-tax deductions.`
      : `After taxes and pre-tax deductions you take home ${ctx.money(summary.net)} a month.`
  }</p>
</div>
</div>
</section>`;
}

function tiles(ctx, s) {
  const over = s.leftover < 0;
  return html`<div class="row">
<section class="card tile col-1" style="flex-basis: 200px"><h2 class="eyebrow">Gross income</h2>
<p class="figure lg">${ctx.money(s.gross)}</p><p class="small muted">${ctx.money(s.gross * 12)} a year</p></section>
<section class="card tile col-1" style="flex-basis: 200px"><h2 class="eyebrow">Take-home pay</h2>
<p class="figure lg">${ctx.money(s.net)}</p><p class="small muted">${s.gross > 0 ? `${pct(s.net, s.gross)} of gross` : 'Add your income'}</p></section>
<section class="card tile col-1" style="flex-basis: 200px"><h2 class="eyebrow">Savings rate</h2>
<p class="figure lg">${s.savingRate === null ? '—' : pct(s.saved, s.gross)}</p><p class="small muted">${ctx.money(s.saved)} a month, counting your 401(k) and HSA</p></section>
<section class="card tile col-1" style="flex-basis: 200px"><h2 class="eyebrow">${over ? 'Over plan' : 'Left over'}</h2>
<p class="figure lg${over ? ' late' : ''}">${ctx.money(Math.abs(s.leftover))}</p><p class="small muted">${over ? 'more than you take home each month' : 'a month with no plan yet'}</p></section>
</div>`;
}

function goalsCard(ctx, summary, goals) {
  if (!goals.length) return '';
  const need = goals.reduce((t, g) => t + g.perMonth, 0);
  const set = summary.savings;
  const scale = Math.max(need, set, 1);
  const gap = need - set;
  return html`<section class="card tight" aria-labelledby="goalsave-title">
<div class="card-head"><h2 class="eyebrow" id="goalsave-title">Savings and your goals</h2><a class="card-link" href="/timeline">Open timeline →</a></div>
<p class="text-pretty">Your saving goals need about <strong>${ctx.money(need)} a month</strong> to finish on time. You set aside <strong>${ctx.money(set)} a month</strong> from take-home pay${
    gap > 0 ? html`, which leaves them <span class="late">${ctx.money(gap)} short</span>` : ', which covers them'
  }.</p>
<div class="compare">
<div><div class="split small" style="padding: 0 0 4px"><span class="muted">Goals need</span><span class="strong num">${ctx.money(need)}</span></div>${bar(need / scale, 'need', `Goals need ${ctx.money(need)} a month`)}</div>
<div><div class="split small" style="padding: 0 0 4px"><span class="muted">You save</span><span class="strong num">${ctx.money(set)}</span></div>${bar(set / scale, '', `You save ${ctx.money(set)} a month`)}</div>
</div>
<ul class="list" style="margin-top: 8px">${goals.map(
    (g) => html`<li class="split"><a href="/timeline?goal=${g.id}" class="strong" style="color: var(--ink); text-decoration: none">${g.title}</a><span class="small muted num">${ctx.money(g.perMonth)} a month</span></li>`,
  )}</ul>
</section>`;
}

function groupCard(ctx, g) {
  return html`<section class="card tight" aria-labelledby="group-${g.id}">
<div class="group-head"><i class="sw s-${g.id === 'income' ? 'income' : g.id}" aria-hidden="true"></i><h2 id="group-${g.id}">${g.label}</h2>
<span class="total">${ctx.money(g.total)}</span></div>
${
  g.lines.length
    ? html`<ul>${g.lines.map((l) => {
        const sub = [frequencyText(ctx, l), l.kind === 'pretax' && l.is_saving ? 'counts as saving' : '', l.note].filter(Boolean).join(' · ');
        return html`<li class="line-row"><div class="name"><a href="/income/lines/${l.id}">${l.name}</a>${sub && html`<span class="s">${sub}</span>`}</div>
<span class="amt">${ctx.money(l.monthly)}</span></li>`;
      })}</ul>`
    : html`<p class="small muted">${g.hint}</p>`
}
<a class="btn dashed" href="/income/lines/new?kind=${g.id}">Add ${g.one}</a>
</section>`;
}

export function incomePage(ctx, { summary, view, goals }) {
  const body = html`${pageHead({
    kicker: 'Where your monthly income goes',
    title: 'Income Visualizer',
    actions: summary.hasLines && html`<a class="btn primary" href="/income/lines/new">Add a line</a>`,
  })}
${
  summary.hasLines
    ? html`<div class="toolbar"><nav class="seg" aria-label="Show income">${VIEWS.map(
        (v) => html`<a href="/income?view=${v.id}" aria-current="${v.id === view ? 'true' : 'false'}">${v.label}</a>`,
      )}</nav><span class="small muted">All amounts are per month</span></div>
${breakdown(ctx, summary, view)}
${tiles(ctx, summary)}
${goalsCard(ctx, summary, goals)}
<div class="group-grid">${KINDS.map((k) => groupCard(ctx, summary.groups[k.id]))}</div>`
    : html`<section class="card"><div class="empty"><h2 class="heading">Map out a typical month</h2>
<p>Add your income, then what comes out of it: taxes and paycheck deductions, set expenses like rent and insurance, everyday spending and savings. The chart shows where each dollar goes, before or after tax.</p>
<p>Enter each amount however you know it: per paycheck, monthly, yearly, or as a percent of gross pay.</p>
<a class="btn primary" href="/income/lines/new?kind=income">Add your income</a></div></section>`
}`;
  return layout(ctx, { title: 'Income Visualizer', active: 'income', body });
}

// ---------- Add or edit a line ----------

export function lineFormPage(ctx, { line, values: v, errors }) {
  const isNew = !line;
  const kind = kindInfo(v.kind) ?? KINDS[0];
  const symbol = currencySymbol(ctx.currency);
  const body = html`${pageHead({ kicker: html`<a href="/income">← Income Visualizer</a>`, title: isNew ? `Add ${kind.one}` : line.name })}
<form class="card form" method="post" action="${isNew ? '/income/lines' : `/income/lines/${line.id}`}">
${errorsBox(errors)}
<fieldset><legend>What is it?</legend>
<div class="choices">${KINDS.map((k) => html`<label class="choice"><input type="radio" name="kind" value="${k.id}"${checked(v.kind === k.id)}> ${k.label}</label>`)}</div>
${KINDS.map((k) => html`<p class="hint" data-show-when="kind=${k.id}"${k.id === kind.id ? '' : ' hidden'}>${k.hint}</p>`)}
</fieldset>
<div class="field"><label for="name">Name</label>
<input class="input" id="name" name="name" value="${v.name}" maxlength="60" required${isNew ? ' autofocus' : ''} list="suggestions" placeholder="${kind.suggestions[0]}">
<datalist id="suggestions">${kind.suggestions.map((s) => html`<option value="${s}"></option>`)}</datalist></div>
<div class="fields">
<div class="field"><label for="amount">Amount</label>
<input class="input" id="amount" name="amount" inputmode="decimal" value="${v.amount}" required placeholder="${symbol}0"></div>
<div class="field"><label for="frequency">How often</label>
<select class="input select" id="frequency" name="frequency">${FREQUENCIES.map(
    (f) => html`<option value="${f.id}"${selected(v.frequency === f.id)}>${f.option}</option>`,
  )}</select>
<p class="hint">A percent of gross pay is for taxes and paycheck deductions.</p></div>
</div>
<label class="choice" style="align-self: flex-start" data-show-when="kind=pretax"><input type="checkbox" name="is_saving" value="1"${checked(v.is_saving)}> This is saving, like a 401(k) or HSA</label>
<div class="field"><label for="note">Note <span class="muted">(optional)</span></label>
<input class="input" id="note" name="note" value="${v.note}" maxlength="120" placeholder="Due on the 1st, autopay"></div>
<div class="form-actions"><button class="btn primary" type="submit">${isNew ? 'Add' : 'Save changes'}</button><a class="btn" href="/income">Cancel</a></div>
</form>
${
  !isNew &&
  html`<section class="card tight danger-zone"><h2 class="eyebrow">Delete</h2>
<form method="post" action="/income/lines/${line.id}/delete" class="form-actions" data-confirm="Delete ${line.name}?">
<button class="btn danger" type="submit">Delete this line</button></form></section>`
}`;
  return layout(ctx, { title: isNew ? `Add ${kind.one}` : line.name, active: 'income', body, narrow: true });
}
