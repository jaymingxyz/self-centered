import { intervalLabel } from '../domain/checklists.js';
import {
  BETTER,
  HEALTH_RANGES,
  PRESETS,
  STATUS_LABEL,
  changeTone,
  entriesSince,
  fmtReading,
  fmtValue,
  rangeStatus,
} from '../domain/health.js';
import { addDays, fmtDate } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { trendChart } from './charts.js';
import { goalRow } from './goal-text.js';
import { layout, pageHead } from './layout.js';
import { checked, errorsBox, hidden, returnField, selected } from './ui.js';

const TONE_CLASS = { good: 'up', bad: 'down-bad', flat: 'muted' };

function statusPill(status) {
  if (!status) return '';
  return html`<span class="pill ${status === 'in' ? 'ahead' : 'behind'}">${STATUS_LABEL[status]}</span>`;
}

function shortDate(ctx, date) {
  return date.slice(0, 4) === ctx.today.slice(0, 4) ? fmtDate(date, 'short') : fmtDate(date);
}

// "↓ 0.6 lb"
function changeText(m, delta) {
  if (delta === null || delta === undefined) return '';
  if (delta === 0) return 'No change';
  const unit = m.unit ? ` ${m.unit}` : '';
  return html`<span class="${TONE_CLASS[changeTone(m, delta)]}" aria-hidden="true">${delta > 0 ? '↑' : '↓'}</span><span class="visually-hidden">${delta > 0 ? 'up' : 'down'}</span> ${fmtValue(m, Math.abs(delta))}${unit}`;
}

export function rangeText(m) {
  const lo = m.target_low;
  const hi = m.target_high;
  const unit = m.unit ? ` ${m.unit}` : '';
  if (lo != null && hi != null) return `${fmtValue(m, lo)}–${fmtValue(m, hi)}${unit}`;
  if (hi != null) return `at most ${fmtValue(m, hi)}${unit}`;
  if (lo != null) return `at least ${fmtValue(m, lo)}${unit}`;
  return '';
}

function presetLinks() {
  return html`<div class="chips">${PRESETS.map((p) => html`<a href="/wellness/metrics/new?preset=${p.id}">${p.name}</a>`)}
<a href="/wellness/metrics/new">Something else</a></div>`;
}

function pairIds(metrics) {
  return metrics
    .filter((m) => m.kind === 'pair')
    .map((m) => `metric_id=${m.id}`)
    .join(',');
}

function quickLog(ctx, metrics) {
  const pairs = pairIds(metrics);
  return html`<form class="card form" method="post" action="/wellness/entries" aria-labelledby="log-title">
<h2 class="eyebrow" id="log-title">Log a measurement</h2>
${returnField(ctx)}
<div class="log-row">
<div class="field"><label for="q-metric">Measurement</label>
<select class="input select" id="q-metric" name="metric_id">${metrics.map(
    (m) => html`<option value="${m.id}">${m.name}${m.unit ? ` (${m.unit})` : ''}</option>`,
  )}</select></div>
<div class="field"><label for="q-value">Reading</label><input class="input" id="q-value" name="value" inputmode="decimal" autocomplete="off" required></div>
${pairs && html`<div class="field" data-show-when="${pairs}"><label for="q-value2">Second number</label><input class="input" id="q-value2" name="value2" inputmode="decimal" autocomplete="off"></div>`}
<div class="field"><label for="q-date">Date</label><input class="input" type="date" id="q-date" name="measured_on" value="${ctx.today}" max="${ctx.today}" required></div>
<button class="btn primary" type="submit">Save</button>
</div>
</form>`;
}

function metricCard(ctx, m) {
  const recent = entriesSince(m, addDays(ctx.today, -365));
  return html`<article class="card tight metric" aria-labelledby="metric-${m.id}">
<h2 class="eyebrow" id="metric-${m.id}"><a href="/wellness/metrics/${m.id}">${m.name}</a></h2>
${
  m.latest
    ? html`<div class="metric-top"><p class="metric-value"><span class="figure md">${fmtReading(m, m.latest, { unit: false })}</span>${m.unit && html` <span class="muted">${m.unit}</span>`}</p>${statusPill(m.status)}</div>
<p class="s">${shortDate(ctx, m.latest.measured_on)}${m.change !== null && html` · ${changeText(m, m.change)} since ${shortDate(ctx, m.previous.measured_on)}`}</p>
${recent.length > 1 ? trendChart(m, recent, { from: recent[0].measured_on, to: ctx.today, compact: true }) : html`<p class="tiny muted">Log another reading to see a trend.</p>`}`
    : html`<p class="muted">No readings yet.</p>`
}
<a class="card-link" href="/wellness/metrics/${m.id}">History →</a>
</article>`;
}

function checkupsCard(ctx, checkups) {
  return html`<section class="card tight col-1" aria-labelledby="checkups-title">
<div class="card-head"><h2 class="eyebrow" id="checkups-title">Checkups</h2><a class="card-link" href="/checklists">All checklists →</a></div>
${
  checkups.length
    ? html`<ul class="list">${checkups.map(
        ({ item, next }) => html`<li class="split-row">
<div class="info"><a href="/checklists/${item.id}">${item.title}</a>
<span class="s">${intervalLabel(item.every_months)}${item.lastDone && ` · last done ${shortDate(ctx, item.lastDone)}`}</span></div>
<span class="when">${!next ? '' : next.state === 'overdue' ? html`<span class="late">Overdue</span>` : `Due ${shortDate(ctx, next.due)}`}</span>
</li>`,
      )}</ul>`
    : html`<div class="empty"><p>Add checkups like a physical, dentist or eye exam to the Wellness category in Checklists, and they'll show here.</p>
<a class="btn" href="/checklists/new?every=12">Add a checkup</a></div>`
}
</section>`;
}

function goalsCard(ctx, goals) {
  return html`<section class="card tight col-2" aria-labelledby="hgoals-title">
<div class="card-head"><h2 class="eyebrow" id="hgoals-title">Wellness goals</h2><a class="card-link" href="/timeline?area=Wellness">Open timeline →</a></div>
${
  goals.length
    ? html`<ul class="list">${goals.map((g) => goalRow(ctx, g))}</ul>`
    : html`<div class="empty"><p>Goals in the Wellness area of your timeline show up here.</p><a class="btn" href="/goals/new?area=Wellness">Set a wellness goal</a></div>`
}
</section>`;
}

export function wellnessPage(ctx, { metrics, checkups, goals }) {
  const active = metrics.filter((m) => !m.archived);
  const archived = metrics.filter((m) => m.archived);
  const body = html`${pageHead({
    kicker: 'Your measurements, checkups and wellness goals',
    title: 'Wellness',
    actions: html`<a class="btn" href="/wellness/metrics/new">Track something new</a>${active.length > 0 && html`<a class="btn primary" href="/wellness/log">Log a measurement</a>`}`,
  })}
${
  active.length
    ? html`${quickLog(ctx, active)}<div class="metric-grid">${active.map((m) => metricCard(ctx, m))}</div>`
    : html`<section class="card"><div class="empty"><h2 class="heading">What would you like to keep an eye on?</h2>
<p>Pick something to track, then log a reading whenever you measure it: after a checkup, each morning, or once a week. You choose the units and, if you like, a target range.</p>
${presetLinks()}</div></section>`
}
<div class="row">${goalsCard(ctx, goals)}${checkupsCard(ctx, checkups)}</div>
${
  archived.length > 0 &&
  html`<details class="card tight"><summary class="strong">Archived measurements (${archived.length})</summary>
<ul>${archived.map((m) => html`<li class="ledger-row closed"><div class="name"><a href="/wellness/metrics/${m.id}">${m.name}</a>
<span class="s">${m.entries.length} reading${m.entries.length === 1 ? '' : 's'}</span></div></li>`)}</ul></details>`
}`;
  return layout(ctx, { title: 'Wellness', active: 'wellness', body });
}

// ---------- One measurement ----------

function legend(m) {
  const items = [];
  if (m.kind === 'pair') {
    items.push(html`<span><i class="k-line" aria-hidden="true"></i>${m.label1 || 'First'}</span>`);
    items.push(html`<span><i class="k-line dashed" aria-hidden="true"></i>${m.label2 || 'Second'}</span>`);
  }
  if (rangeText(m)) items.push(html`<span><i class="k-band" aria-hidden="true"></i>Your range: ${rangeText(m)}${m.kind === 'pair' ? ` (${(m.label1 || 'first number').toLowerCase()})` : ''}</span>`);
  return items.length ? html`<div class="legend">${items}</div>` : '';
}

function historyTable(ctx, m, showAll) {
  const rows = [...m.entries].reverse();
  const shown = showAll ? rows : rows.slice(0, 20);
  return html`<section class="card tight" aria-labelledby="hist-title">
<div class="card-head"><h2 class="eyebrow" id="hist-title">History</h2><span class="small muted">${rows.length} reading${rows.length === 1 ? '' : 's'}</span></div>
${
  rows.length
    ? html`<div class="scroll-x"><table class="table">
<thead><tr><th>Date</th><th class="r">Reading</th><th class="r">Change</th><th style="padding-left: 16px">Note</th><th class="r"><span class="visually-hidden">Remove</span></th></tr></thead>
<tbody>${shown.map((e, i) => {
        const prev = rows[i + 1];
        const status = rangeStatus(m, e.value);
        return html`<tr><td>${fmtDate(e.measured_on)}</td>
<td class="r strong">${fmtReading(m, e)}${status && status !== 'in' ? html` <span class="late tiny">${STATUS_LABEL[status].split(' ')[0].toLowerCase()}</span>` : ''}</td>
<td class="r small">${prev ? changeText(m, e.value - prev.value) : html`<span class="muted">—</span>`}</td>
<td class="small muted" style="padding-left: 16px">${e.note}</td>
<td class="r"><form method="post" action="/wellness/entries/${e.id}/delete" data-confirm="Remove the ${fmtDate(e.measured_on)} reading?" data-keep-scroll>
<button class="btn compact" type="submit" aria-label="Remove the ${fmtDate(e.measured_on)} reading">Remove</button></form></td></tr>`;
      })}</tbody></table></div>
${!showAll && rows.length > shown.length && html`<a class="card-link" href="/wellness/metrics/${m.id}?all=1#hist-title">Show all ${rows.length} readings</a>`}`
    : html`<p class="muted">No readings yet.</p>`
}
</section>`;
}

export function metricFields(v, { isNew }) {
  return html`<div class="fields">
<div class="field"><label for="name">Name</label><input class="input" id="name" name="name" value="${v.name}" maxlength="60" required placeholder="Resting heart rate"></div>
<div class="field"><label for="unit">Unit <span class="muted">(optional)</span></label><input class="input" id="unit" name="unit" value="${v.unit}" maxlength="20" placeholder="bpm"></div>
</div>
${
  isNew
    ? html`<fieldset><legend>Each reading is</legend><div class="choices">
<label class="choice"><input type="radio" name="kind" value="single"${checked(v.kind !== 'pair')}> One number</label>
<label class="choice"><input type="radio" name="kind" value="pair"${checked(v.kind === 'pair')}> Two numbers, like blood pressure</label>
</div></fieldset>`
    : hidden('kind', v.kind)
}
<div class="fields" data-show-when="kind=pair">
<div class="field"><label for="label1">First number is</label><input class="input" id="label1" name="label1" value="${v.label1}" maxlength="30" placeholder="Systolic"></div>
<div class="field"><label for="label2">Second number is</label><input class="input" id="label2" name="label2" value="${v.label2}" maxlength="30" placeholder="Diastolic"></div>
</div>
<div class="fields">
<div class="field"><label for="better">Which way is better?</label>
<select class="input select" id="better" name="better">${BETTER.map((b) => html`<option value="${b.id}"${selected(v.better === b.id)}>${b.label}</option>`)}</select>
<p class="hint">Colors changes blue when they're good news.</p></div>
<div class="field"><label for="decimals">Precision</label>
<select class="input select" id="decimals" name="decimals">
<option value="0"${selected(String(v.decimals) === '0')}>Whole numbers (58)</option>
<option value="1"${selected(String(v.decimals) === '1')}>One decimal (176.4)</option>
<option value="2"${selected(String(v.decimals) === '2')}>Two decimals (5.25)</option>
</select></div>
</div>
<fieldset><legend>Your target range <span class="muted">(optional)</span></legend>
<div class="fields">
<div class="field"><label for="target_low">At least</label><input class="input" id="target_low" name="target_low" inputmode="decimal" value="${v.target_low}"></div>
<div class="field"><label for="target_high">At most</label><input class="input" id="target_high" name="target_high" inputmode="decimal" value="${v.target_high}"></div>
</div>
<p class="hint">Your own goal or a range from your doctor. Fill in one side, both, or neither.${v.kind === 'pair' ? ' For two numbers, the range applies to the first.' : ''}</p>
</fieldset>`;
}

export function metricPage(ctx, { metric: m, range, showAll, values, errors }) {
  const r = HEALTH_RANGES.find((x) => x.id === range) ?? HEALTH_RANGES[2];
  const from = r.days === Infinity ? (m.entries[0]?.measured_on ?? ctx.today) : addDays(ctx.today, -r.days);
  const shown = entriesSince(m, from);
  const body = html`${pageHead({
    kicker: html`<a href="/wellness">← Wellness</a>`,
    title: m.name,
    actions: !m.archived && html`<a class="btn primary" href="/wellness/log?metric=${m.id}">Log a reading</a>`,
  })}
<section class="card" aria-label="Latest and trend">
<div class="row">
<div class="field" style="flex: 1 1 240px; gap: 14px">
<h2 class="eyebrow">Latest</h2>
${
  m.latest
    ? html`<p class="metric-value"><span class="figure xl">${fmtReading(m, m.latest, { unit: false })}</span>${m.unit && html` <span class="muted">${m.unit}</span>`}</p>
<div class="badges" style="align-items: center"><span class="small muted">${fmtDate(m.latest.measured_on)}</span>${statusPill(m.status)}</div>
<dl class="facts">
${m.change !== null && html`<div><dt>Since ${shortDate(ctx, m.previous.measured_on)}</dt><dd>${changeText(m, m.change)}</dd></div>`}
${m.changes.map((c) => c.delta !== null && html`<div><dt>${c.days === 30 ? 'Last 30 days' : 'Last year'}</dt><dd>${changeText(m, c.delta)}</dd></div>`)}
</dl>`
    : html`<p class="muted">No readings yet.</p>`
}
</div>
<div class="field" style="flex: 3 1 480px; gap: 16px">
<div class="toolbar"><h2 class="strong" style="font-size: 15px">${m.name}, ${r.title}</h2>
<nav class="seg" aria-label="Chart range">${HEALTH_RANGES.map(
    (x) => html`<a href="/wellness/metrics/${m.id}?range=${x.id}" aria-current="${x.id === r.id ? 'true' : 'false'}">${x.label}</a>`,
  )}</nav></div>
${shown.length > 1 ? trendChart(m, shown, { from, to: ctx.today }) : html`<p class="chart-empty">${shown.length ? 'Log one more reading in this range to see a trend.' : 'No readings in this range.'}</p>`}
${legend(m)}
</div>
</div>
</section>
${historyTable(ctx, m, showAll)}
<form class="card form" method="post" action="/wellness/metrics/${m.id}">
<h2 class="eyebrow">Settings</h2>
${errorsBox(errors)}
${metricFields(values, { isNew: false })}
<div class="form-actions"><button class="btn primary" type="submit">Save changes</button></div>
</form>
<section class="card tight danger-zone"><h2 class="eyebrow">Archive or delete</h2>
${
  m.archived
    ? html`<p class="muted">This measurement is archived: it's hidden from the Wellness page but keeps its history.</p>
<form method="post" action="/wellness/metrics/${m.id}/archive" class="form-actions"><button class="btn" type="submit">Bring it back</button></form>`
    : html`<p class="muted">Stopped tracking this? Archiving hides it from the Wellness page and keeps its history.</p>
<form method="post" action="/wellness/metrics/${m.id}/archive" class="form-actions"><button class="btn" type="submit">Archive</button></form>`
}
<p class="muted">Deleting removes the measurement and every reading.</p>
<form method="post" action="/wellness/metrics/${m.id}/delete" class="form-actions" data-confirm="Delete ${m.name} and all of its readings? This can't be undone.">
<button class="btn danger" type="submit">Delete</button></form>
</section>`;
  return layout(ctx, { title: m.name, active: 'wellness', body, narrow: true });
}

export function newMetricPage(ctx, { values, errors }) {
  const body = html`${pageHead({ kicker: html`<a href="/wellness">← Wellness</a>`, title: 'Track something new' })}
<section class="card tight"><h2 class="eyebrow">Start from a common one</h2>${presetLinks()}</section>
<form class="card form" method="post" action="/wellness/metrics">
${errorsBox(errors)}
${metricFields(values, { isNew: true })}
<div class="fields">
<div class="field"><label for="first_value">First reading <span class="muted">(optional)</span></label><input class="input" id="first_value" name="value" inputmode="decimal" value="${values.value}"></div>
<div class="field" data-show-when="kind=pair"><label for="first_value2">Second number</label><input class="input" id="first_value2" name="value2" inputmode="decimal" value="${values.value2}"></div>
<div class="field"><label for="measured_on">Taken on</label><input class="input" type="date" id="measured_on" name="measured_on" value="${values.measured_on}" max="${ctx.today}"></div>
</div>
<div class="form-actions"><button class="btn primary" type="submit">Start tracking</button><a class="btn" href="/wellness">Cancel</a></div>
</form>`;
  return layout(ctx, { title: 'Track something new', active: 'wellness', body, narrow: true });
}

export function logPage(ctx, { metrics, metric, values, errors }) {
  const m = metric;
  const pairs = pairIds(metrics);
  const body = html`${pageHead({ kicker: html`<a href="${m ? `/wellness/metrics/${m.id}` : '/wellness'}">← ${m ? m.name : 'Wellness'}</a>`, title: m ? `Log ${m.name.toLowerCase()}` : 'Log a measurement' })}
<form class="card form" method="post" action="/wellness/entries">
${errorsBox(errors)}
${hidden('return_to', m ? `/wellness/metrics/${m.id}` : '/wellness')}
${
  m
    ? hidden('metric_id', m.id)
    : html`<div class="field"><label for="metric_id">Measurement</label>
<select class="input select" id="metric_id" name="metric_id">${metrics.map(
        (x) => html`<option value="${x.id}"${selected(String(x.id) === String(values.metric_id))}>${x.name}${x.unit ? ` (${x.unit})` : ''}</option>`,
      )}</select></div>`
}
<div class="fields">
<div class="field"><label for="value">${m?.kind === 'pair' ? m.label1 || 'First number' : 'Reading'}${m?.unit && html` <span class="muted">(${m.unit})</span>`}</label>
<input class="input" id="value" name="value" inputmode="decimal" value="${values.value}" required autofocus></div>
${
  (m ? m.kind === 'pair' : pairs) &&
  html`<div class="field"${!m ? html` data-show-when="${pairs}"` : ''}><label for="value2">${m ? m.label2 || 'Second number' : 'Second number'}</label>
<input class="input" id="value2" name="value2" inputmode="decimal" value="${values.value2}"></div>`
}
<div class="field"><label for="measured_on">Date</label><input class="input" type="date" id="measured_on" name="measured_on" value="${values.measured_on}" max="${ctx.today}" required></div>
</div>
<div class="field"><label for="note">Note <span class="muted">(optional)</span></label><input class="input" id="note" name="note" value="${values.note}" maxlength="200" placeholder="At the doctor's, after a run…"></div>
<p class="hint">One reading per day: logging the same date again replaces it.</p>
<div class="form-actions"><button class="btn primary" type="submit">Save reading</button><a class="btn" href="${m ? `/wellness/metrics/${m.id}` : '/wellness'}">Cancel</a></div>
</form>`;
  return layout(ctx, { title: 'Log a measurement', active: 'wellness', body, narrow: true });
}
