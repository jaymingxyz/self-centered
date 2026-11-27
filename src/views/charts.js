import { fmtReading } from '../domain/health.js';
import { MONTHS, dayNumber, fmtDate, fmtMonth, fromMonthIndex, monthIndex, monthKey } from '../lib/dates.js';
import { html } from '../lib/html.js';

const W = 1000;

function niceStep(range, ticks) {
  const raw = range / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= raw) return m * mag;
  return 10 * mag;
}

function hoverData(ctx, points) {
  return JSON.stringify(points.map((p) => ({ x: p.x, y: p.y, label: fmtMonth(p.month, 'monthLong'), value: ctx.money(p.net) })));
}

function hoverLayer(height) {
  return html`<line class="xhair" x1="0" x2="0" y1="0" y2="${height}" hidden></line>
<circle class="hover-dot" r="7" cx="0" cy="0" hidden></circle>`;
}

function linePath(points) {
  return points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
}

function describe(ctx, series) {
  const first = series[0];
  const last = series[series.length - 1];
  return `Net worth by month, from ${ctx.money(first.net)} in ${fmtMonth(first.month)} to ${ctx.money(last.net)} in ${fmtMonth(last.month)}`;
}

// Small area chart for the Overview card.
export function sparkline(ctx, series) {
  const H = 160;
  const values = series.map((p) => p.net);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || Math.abs(max) || 1;
  const lo = min - range * 0.12;
  const hi = max + range * 0.06;
  const points = series.map((p, i) => ({
    ...p,
    x: series.length === 1 ? W : (i / (series.length - 1)) * W,
    y: H - ((p.net - lo) / (hi - lo)) * H,
  }));
  const end = points[points.length - 1];
  const line = linePath(points);
  return html`<figure class="chart">
<div class="chart-area" data-chart='${hoverData(ctx, points)}' data-height="${H}">
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${describe(ctx, series)}">
<path class="area" d="${line}L${W} ${H}L0 ${H}Z"></path>
<path class="line" d="${line}"></path>
<circle class="end-halo" cx="${end.x}" cy="${end.y}" r="15"></circle>
<circle class="end-dot" cx="${end.x}" cy="${end.y}" r="8"></circle>
${hoverLayer(H)}
</svg>
<div class="chart-tip" hidden></div>
</div>
<figcaption class="chart-x ends"><span>${fmtMonth(series[0].month)} · ${ctx.money(series[0].net)}</span><span>Today</span></figcaption>
</figure>`;
}

// A measurement over time. x is proportional to the date, so irregular
// readings are spaced honestly. Pairs (blood pressure) draw the second
// number as a dashed line; the person's own range is a shaded band.
export function trendChart(metric, entries, { from, to, compact = false }) {
  const H = compact ? 64 : 260;
  const t0 = dayNumber(from);
  const t1 = Math.max(dayNumber(to), t0 + 1);
  const xOf = (date) => ((dayNumber(date) - t0) / (t1 - t0)) * W;
  const pair = metric.kind === 'pair';
  const hasSecond = (e) => pair && e.value2 !== null && e.value2 !== undefined;
  const values = entries.flatMap((e) => (hasSecond(e) ? [e.value, e.value2] : [e.value]));
  const bounds = compact ? [] : [metric.target_low, metric.target_high].filter((v) => v !== null && v !== undefined);
  let min = Math.min(...values, ...bounds);
  let max = Math.max(...values, ...bounds);
  if (min === max) {
    min -= 100;
    max += 100;
  }
  let lo;
  let hi;
  const ticks = [];
  let tickDecimals = 0;
  if (compact) {
    const pad = (max - min) * 0.15;
    lo = min - pad;
    hi = max + pad;
  } else {
    const step = niceStep(max - min, 4);
    lo = Math.floor(min / step) * step;
    hi = Math.ceil(max / step) * step;
    tickDecimals = step < 10 ? 2 : step < 100 ? 1 : 0;
    for (let v = hi; v >= lo - step / 2; v -= step) ticks.push(v);
  }
  const yOf = (v) => H - ((v - lo) / (hi - lo)) * H;
  const first = entries.map((e) => ({ x: xOf(e.measured_on), y: yOf(e.value), e }));
  const second = entries.filter(hasSecond).map((e) => ({ x: xOf(e.measured_on), y: yOf(e.value2), e }));
  const end = first[first.length - 1];

  if (compact) {
    return html`<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
${second.length > 1 && html`<path class="line dashed" d="${linePath(second)}"></path>`}
<path class="line" d="${linePath(first)}"></path></svg>`;
  }

  let band = '';
  if (bounds.length) {
    const top = Math.max(0, yOf(metric.target_high ?? hi));
    const bottom = Math.min(H, yOf(metric.target_low ?? lo));
    if (bottom > top) band = html`<rect class="band" x="0" y="${top}" width="${W}" height="${bottom - top}"></rect>`;
  }

  const months = [];
  for (let k = monthIndex(monthKey(from)) + 1; k <= monthIndex(monthKey(to)); k++) months.push(fromMonthIndex(k));
  const every = Math.max(1, Math.ceil(months.length / 6));
  const multiYear = from.slice(0, 4) !== to.slice(0, 4);
  const labels = months.filter((_, i) => i % every === 0);
  const tickFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: tickDecimals, maximumFractionDigits: tickDecimals });
  const hover = JSON.stringify(first.map((p) => ({ x: p.x, y: p.y, label: fmtDate(p.e.measured_on), value: fmtReading(metric, p.e) })));
  const label = `${metric.name} from ${fmtReading(metric, entries[0])} on ${fmtDate(entries[0].measured_on)} to ${fmtReading(metric, end.e)} on ${fmtDate(end.e.measured_on)}`;

  return html`<figure class="chart">
<div class="chart-plot">
<div class="chart-y" aria-hidden="true">${ticks.map((t) => html`<span>${tickFormat.format(t / 100)}</span>`)}</div>
<div class="chart-area" data-chart='${hover}' data-height="${H}">
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
${band}
<path class="gridlines" d="${ticks.map((t) => `M0 ${yOf(t).toFixed(1)}H${W}`).join('')}"></path>
${second.length > 1 && html`<path class="line dashed" d="${linePath(second)}"></path>`}
${first.length > 1 && html`<path class="line" d="${linePath(first)}"></path>`}
${first.length <= 40 && first.map((p) => html`<circle class="pt" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5"></circle>`)}
${second.length <= 40 && second.map((p) => html`<circle class="pt hollow" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5"></circle>`)}
<circle class="end-dot" cx="${end.x}" cy="${end.y}" r="8"></circle>
${hoverLayer(H)}
</svg>
<div class="chart-tip" hidden></div>
</div>
</div>
<figcaption class="chart-x" aria-hidden="true">${labels.map(
    (k) => html`<span style="left: ${(xOf(`${k}-01`) / W) * 100}%">${MONTHS[Number(k.slice(5, 7)) - 1]}${multiYear && ` ’${k.slice(2, 4)}`}</span>`,
  )}</figcaption>
</figure>`;
}

// One ring segment from angle a0 to a1 (radians, clockwise from 3 o'clock).
function arcPath(c, outer, inner, a0, a1) {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    // A full ring can't be one arc; draw it as two halves.
    const mid = a0 + Math.PI;
    return arcPath(c, outer, inner, a0, mid) + arcPath(c, outer, inner, mid, a1);
  }
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const at = (rad, a) => `${(c + rad * Math.cos(a)).toFixed(2)} ${(c + rad * Math.sin(a)).toFixed(2)}`;
  return `M${at(outer, a0)}A${outer} ${outer} 0 ${large} 1 ${at(outer, a1)}L${at(inner, a1)}A${inner} ${inner} 0 ${large} 0 ${at(inner, a0)}Z`;
}

// A donut of parts of a whole, starting at 12 o'clock. Each slice brings
// its own `tip` text; the center shows the headline figure.
export function donut(slices, { base, centerValue, centerLabel, description }) {
  const C = 110;
  let angle = -Math.PI / 2;
  const arcs = slices.map((s) => {
    const a0 = angle;
    angle += (s.value / base) * Math.PI * 2;
    return { ...s, d: arcPath(C, 106, 68, a0, angle) };
  });
  return html`<figure class="donut has-tips">
<div class="donut-ring">
<svg viewBox="0 0 220 220" role="img" aria-label="${description}">
${arcs.map((a) => html`<path class="slice s-${a.id}" d="${a.d}" data-tip="${a.tip}"><title>${a.tip}</title></path>`)}
</svg>
<div class="donut-center" aria-hidden="true"><span class="figure md">${centerValue}</span><span class="small muted">${centerLabel}</span></div>
<div class="chart-tip" hidden></div>
</div>
</figure>`;
}

// Net worth line chart with a y axis, for the Wealth page.
export function lineChart(ctx, series) {
  const H = 300;
  const values = series.map((p) => p.net);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= Math.abs(min) * 0.05 || 100000;
    max += Math.abs(max) * 0.05 || 100000;
  }
  const step = niceStep(max - min, 5);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = hi; v >= lo - step / 2; v -= step) ticks.push(v);
  const y = (v) => H - ((v - lo) / (hi - lo)) * H;
  const points = series.map((p, i) => ({ ...p, x: (i / (series.length - 1)) * W, y: y(p.net) }));
  const end = points[points.length - 1];

  const every = Math.max(1, Math.ceil(points.length / 6));
  const labels = points.filter((_, i) => (points.length - 1 - i) % every === 0);
  const multiYear = series[0].month.slice(0, 4) !== end.month.slice(0, 4);

  return html`<figure class="chart">
<div class="chart-plot">
<div class="chart-y" aria-hidden="true">${ticks.map((t) => html`<span>${ctx.money(t, { compact: true })}</span>`)}</div>
<div class="chart-area" data-chart='${hoverData(ctx, points)}' data-height="${H}">
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${describe(ctx, series)}">
<path class="gridlines" d="${ticks.map((t) => `M0 ${y(t).toFixed(1)}H${W}`).join('')}"></path>
<path class="line" d="${linePath(points)}"></path>
<circle class="end-halo" cx="${end.x}" cy="${end.y}" r="15"></circle>
<circle class="end-dot" cx="${end.x}" cy="${end.y}" r="8"></circle>
${hoverLayer(H)}
</svg>
<div class="chart-tip" hidden></div>
</div>
</div>
<figcaption class="chart-x" aria-hidden="true">${labels.map(
    (p) => html`<span style="left: ${(p.x / W) * 100}%">${MONTHS[Number(p.month.slice(5, 7)) - 1]}${multiYear && ` ’${p.month.slice(2, 4)}`}</span>`,
  )}</figcaption>
</figure>`;
}
