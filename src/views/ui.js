import { PACE_LABEL } from '../domain/goals.js';
import { html, raw } from '../lib/html.js';

const ICONS = {
  overview: '<circle cx="10" cy="10" r="7.25"/><circle cx="10" cy="10" r="2.25" fill="currentColor" stroke="none"/>',
  wealth: '<path d="M3 16.5h14"/><path d="M4 12.5l3.5-3.5 3 2.5L16 6"/>',
  income: '<circle cx="10" cy="10" r="7.25"/><path d="M10 2.75V10h7.25"/>',
  wellness: '<path d="M2.5 10.5h3.5l2-4.5 3 9 2-4.5h4.5"/>',
  timeline: '<path d="M2.5 10h2M8.5 10h3M15.5 10h2"/><circle cx="6.5" cy="10" r="2"/><circle cx="13.5" cy="10" r="2"/>',
  checklists: '<rect x="3" y="3" width="14" height="14" rx="3.5"/><path d="M6.75 10.25l2.25 2.25 4.25-4.5"/>',
  settings:
    '<path d="M3 6.5h7M14 6.5h3M3 13.5h3M10 13.5h7"/><circle cx="12" cy="6.5" r="2"/><circle cx="8" cy="13.5" r="2"/>',
  signout: '<path d="M8 4H5.5A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/><path d="M12 13.5 15.5 10 12 6.5M15.5 10H8"/>',
  left: '<path d="M12 5l-5 5 5 5"/>',
  right: '<path d="M8 5l5 5-5 5"/>',
  edit: '<path d="M12.5 4.5l3 3L7.5 15.5H4.5v-3z"/>',
};

export function icon(name) {
  return raw(`<svg class="icon" viewBox="0 0 20 20" aria-hidden="true">${ICONS[name]}</svg>`);
}

export const CHECK_SVG = raw('<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.25l2.5 2.5 4.5-5"/></svg>');

const PILL_CLASS = { reached: 'ahead', active: 'active', onpace: 'onpace' };

export function pill(pace) {
  return html`<span class="pill ${PILL_CLASS[pace] ?? pace}">${PACE_LABEL[pace]}</span>`;
}

// A change badge. `good` decides the color: blue when the change is good
// news, orange when it isn't.
export function delta(amount, text, { good } = {}) {
  if (amount === null || amount === undefined) return '';
  const arrow = amount > 0 ? '↑' : amount < 0 ? '↓' : '';
  const isGood = good ?? amount >= 0;
  const cls = amount === 0 ? 'flat' : isGood ? '' : 'bad';
  return html`<span class="delta ${cls}">${arrow && html`<span class="arrow" aria-hidden="true">${arrow}</span>`}${text}</span>`;
}

// "↑ $1,500" in a ledger column; liabilities going down are good news.
export function change(ctx, amount, { liability = false } = {}) {
  if (amount === null || amount === undefined) return html`<span class="muted">—</span>`;
  if (amount === 0) return 'No change';
  const good = liability ? amount < 0 : amount > 0;
  return html`<span class="${good ? 'up' : 'down-bad'}" aria-hidden="true">${amount > 0 ? '↑' : '↓'}</span>
    <span class="visually-hidden">${amount > 0 ? 'up' : 'down'}</span> ${ctx.money(Math.abs(amount))}`;
}

export function hidden(name, value) {
  return html`<input type="hidden" name="${name}" value="${value}">`;
}

export function returnField(ctx) {
  return hidden('return_to', ctx.path + ctx.url.search);
}

export function bar(fraction, cls = '', label = '') {
  const pct = Math.round(Math.max(0, Math.min(1, fraction ?? 0)) * 1000) / 10;
  return html`<div class="bar ${cls}" role="img" aria-label="${label || `${Math.round(pct)} percent of the way`}">
    <span style="width: ${pct}%"></span></div>`;
}

export function pct(fraction) {
  return `${Math.round(fraction * 1000) / 10}%`;
}

export function errorsBox(errors) {
  if (!errors || !errors.length) return '';
  return html`<div class="errors" role="alert"><strong>Please fix ${errors.length === 1 ? 'this' : 'these'}:</strong>
    <ul>${errors.map((e) => html`<li>${e}</li>`)}</ul></div>`;
}

export function selected(cond) {
  return cond ? raw(' selected') : '';
}

export function checked(cond) {
  return cond ? raw(' checked') : '';
}
