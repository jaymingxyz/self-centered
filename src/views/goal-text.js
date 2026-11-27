import { fmtDate } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { fmtCount } from '../lib/money.js';
import { bar, pill } from './ui.js';

// Short descriptions of a goal shared by the Overview, Wellness and Timeline.

// One goal as a list row: title, progress text, bar and pace pill.
export function goalRow(ctx, g) {
  return html`<li class="goal-row">
<div class="info"><a class="t" href="/timeline?goal=${g.id}">${g.title}</a>
<span class="s">${[progressText(ctx, g), dateText(g)].filter(Boolean).join(' · ')}</span></div>
${g.progress !== null && g.status !== 'planned' ? bar(g.progress, g.pace === 'behind' ? 'behind' : '') : html`<span class="spacer" aria-hidden="true"></span>`}
${pill(g.pace)}
</li>`;
}

export function progressText(ctx, g) {
  if (g.measure === 'money') {
    if (g.paydown) return `${ctx.money(g.current)} left`;
    return `${ctx.money(g.current)} of ${ctx.money(g.target_value)}`;
  }
  if (g.measure === 'count') {
    return `${fmtCount(g.current)} of ${fmtCount(g.target_value)}${g.unit ? ` ${g.unit}` : ''}`;
  }
  return '';
}

export function dateText(g) {
  if (g.status === 'done') return `Finished ${fmtDate(g.done_on, 'month')}`;
  if (g.status === 'planned') return `Starts ${fmtDate(g.start_date, 'month')}`;
  return `by ${fmtDate(g.target_date)}`;
}

export function amountText(ctx, g, hundredths) {
  return g.measure === 'money' ? ctx.money(hundredths) : `${fmtCount(hundredths)}${g.unit ? ` ${g.unit}` : ''}`;
}

// "You're $750 ahead of where today's pace puts you."
export function paceSentence(ctx, g) {
  if (g.status !== 'active' || g.progress === null) return '';
  if (g.pace === 'reached') return 'You’ve hit the target. Mark it done when you’re ready.';
  if (g.target_date < ctx.today) return `The target date has passed with ${amountText(ctx, g, g.remaining)} to go.`;
  const step = g.measure === 'money' ? 100 : 10;
  if (Math.abs(g.aheadBy) < step) return 'You’re right on today’s pace.';
  const amount = amountText(ctx, g, Math.abs(g.aheadBy));
  if (g.pace === 'onpace') return `You’re on pace, within ${amount} of where today’s pace puts you.`;
  return g.aheadBy > 0
    ? `You’re ${amount} ahead of where today’s pace puts you.`
    : `You’re ${amount} behind where today’s pace puts you.`;
}

export function perMonthText(ctx, g) {
  if (g.perMonth === null || g.measure !== 'money') return '';
  return g.paydown ? `pay ${ctx.money(g.perMonth)} a month` : `needs ${ctx.money(g.perMonth)} a month`;
}
