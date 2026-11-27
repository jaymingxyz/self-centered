import { html } from '../lib/html.js';
import { currencySymbol } from '../lib/money.js';
import { layout, pageHead } from './layout.js';
import { checked, errorsBox, selected } from './ui.js';

// `values` holds the form's raw strings so a failed submit shows exactly
// what was typed.
export function goalFormPage(ctx, { goal, values: v, errors, areas, accounts }) {
  const isNew = !goal;
  const symbol = currencySymbol(ctx.currency);
  const amount = (name, label, hint, showWhen) => html`<div class="field" data-show-when="${showWhen}">
<label for="${name}">${label}</label>
<input class="input" id="${name}" name="${name}" inputmode="decimal" value="${v[name]}">
${hint && html`<p class="hint">${hint}</p>`}</div>`;

  const body = html`${pageHead({
    kicker: html`<a href="${isNew ? '/timeline' : `/timeline?goal=${goal.id}`}">← Timeline</a>`,
    title: isNew ? 'New goal' : 'Edit goal',
  })}
<form class="card form" method="post" action="${isNew ? '/goals' : `/goals/${goal.id}`}">
${errorsBox(errors)}
<div class="field"><label for="title">What's the goal?</label>
<input class="input" id="title" name="title" value="${v.title}" maxlength="120" required autofocus placeholder="Emergency fund to $30k"></div>
<div class="fields">
<div class="field"><label for="area">Area of life</label>
<input class="input" id="area" name="area" value="${v.area}" maxlength="40" list="areas" required>
<datalist id="areas">${areas.map((a) => html`<option value="${a}"></option>`)}</datalist></div>
<div class="field"><label for="start_date">Start</label><input class="input" type="date" id="start_date" name="start_date" value="${v.start_date}" required></div>
<div class="field"><label for="target_date">Target date</label><input class="input" type="date" id="target_date" name="target_date" value="${v.target_date}" required></div>
</div>

<fieldset><legend>How will you measure it?</legend>
<div class="choices">
<label class="choice"><input type="radio" name="measure" value="money"${checked(v.measure === 'money')}> An amount of money</label>
<label class="choice"><input type="radio" name="measure" value="count"${checked(v.measure === 'count')}> A count</label>
<label class="choice"><input type="radio" name="measure" value="none"${checked(v.measure === 'none')}> Just the dates</label>
</div></fieldset>

<fieldset data-show-when="measure=money"><legend>Where does the number come from?</legend>
<div class="choices">
<label class="choice"><input type="radio" name="source" value="manual"${checked(v.source === 'manual')}> I'll update it</label>
<label class="choice"><input type="radio" name="source" value="account"${checked(v.source === 'account')}${accounts.length ? '' : ' disabled'}> An account's balance</label>
<label class="choice"><input type="radio" name="source" value="networth"${checked(v.source === 'networth')}> My net worth</label>
</div>
<div class="field" data-show-when="measure=money&amp;source=account" style="max-width: 420px">
<label for="account_id">Account</label>
<select class="input select" id="account_id" name="account_id">${accounts.map(
    (a) => html`<option value="${a.id}"${selected(String(a.id) === String(v.account_id))}>${a.name} (${a.kind === 'liability' ? 'owe ' : ''}${ctx.money(a.balance)})</option>`,
  )}</select>
<p class="hint">Progress follows the balance each time you update it. For a loan, start from what you owed and set the target to ${symbol}0.</p></div>
</fieldset>

<div class="fields" data-show-when="measure=money,measure=count">
${amount('start_value', 'Starting from', 'Leave blank to start from 0, or from the current balance or net worth.', 'measure=money,measure=count')}
${amount('target_value', 'Target', '', 'measure=money,measure=count')}
${amount('current_value', 'Where you are now', '', 'measure=count,measure=money&source=manual')}
<div class="field" data-show-when="measure=count"><label for="unit">Counting</label>
<input class="input" id="unit" name="unit" value="${v.unit}" maxlength="30" placeholder="courses, weeks, books"></div>
</div>

<div class="field"><label for="notes">Notes <span class="muted">(optional)</span></label>
<textarea class="textarea" id="notes" name="notes" maxlength="2000">${v.notes}</textarea></div>
${
  !isNew &&
  goal.done_on &&
  html`<div class="field" style="max-width: 240px"><label for="done_on">Finished on</label>
<input class="input" type="date" id="done_on" name="done_on" value="${v.done_on}" required></div>`
}
<div class="form-actions"><button class="btn primary" type="submit">${isNew ? 'Add goal' : 'Save changes'}</button>
<a class="btn" href="${isNew ? '/timeline' : `/timeline?goal=${goal.id}`}">Cancel</a></div>
</form>
${
  !isNew &&
  html`<section class="card tight danger-zone"><h2 class="eyebrow">Delete</h2>
<p class="muted">Deleting removes the goal for good. To keep it on the timeline, mark it done instead.</p>
<form method="post" action="/goals/${goal.id}/delete" class="form-actions" data-confirm="Delete “${goal.title}”? This can't be undone.">
<button class="btn danger" type="submit">Delete goal</button></form></section>`
}`;
  return layout(ctx, { title: isNew ? 'New goal' : 'Edit goal', active: 'timeline', body, narrow: true });
}
