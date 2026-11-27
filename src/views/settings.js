import { REASONS } from '../backup.js';
import { fmtDate } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { CURRENCIES } from '../lib/money.js';
import { THEMES, layout, pageHead } from './layout.js';
import { checked, errorsBox, selected } from './ui.js';
import { versionPanel } from './version.js';

function size(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function backupsSection(ctx, { backups, restoreErrors, empty }) {
  const keep = ctx.config.backupKeep;
  return html`<section class="card form" id="backups" aria-labelledby="backups-title">
<h2 class="eyebrow" id="backups-title">Backups</h2>
<p class="muted text-pretty">${
    keep > 0
      ? `A JSON backup is saved automatically once a day, and the newest ${keep} are kept. A backup is also saved just before any restore or erase, so you can undo either one.`
      : 'Daily backups are off (SC_BACKUP_KEEP=0). A backup is still saved just before any restore or erase.'
  } Saved backups live next to the database, so copy them somewhere else now and then.</p>
${errorsBox(restoreErrors)}
<div class="form-actions">
${!empty && html`<form method="post" action="/settings/backups" class="inline-form"><button class="btn" type="submit">Back up now</button></form>`}
<a class="btn" href="/settings/export.json" download>Download a fresh backup</a>
</div>
${
  backups.length
    ? html`<div class="scroll-x"><table class="table">
<thead><tr><th>Saved</th><th>Why</th><th class="r">Size</th><th class="r"><span class="visually-hidden">Actions</span></th></tr></thead>
<tbody>${backups.map(
        (b) => html`<tr>
<td><span class="strong">${fmtDate(b.date)}</span> <span class="muted small">${b.time}</span></td>
<td class="small">${b.label ?? REASONS[b.reason]}</td>
<td class="r small muted">${size(b.size)}</td>
<td class="r"><div class="actions" style="justify-content: flex-end; flex-wrap: nowrap; padding: 4px 0">
<a class="btn compact" href="/settings/backups/${b.name}" download aria-label="Download the backup from ${fmtDate(b.date)} at ${b.time}">Download</a>
<form method="post" action="/settings/backups/${b.name}/restore" class="inline-form" data-confirm="Replace everything with the backup from ${fmtDate(b.date)} at ${b.time}? Your current data is saved as a backup first.">
<button class="btn compact" type="submit" aria-label="Restore the backup from ${fmtDate(b.date)} at ${b.time}">Restore</button></form>
<form method="post" action="/settings/backups/${b.name}/delete" class="inline-form" data-confirm="Delete the backup from ${fmtDate(b.date)} at ${b.time}? This can't be undone." data-keep-scroll>
<button class="btn compact danger" type="submit" aria-label="Delete the backup from ${fmtDate(b.date)} at ${b.time}">Delete</button></form>
</div></td>
</tr>`,
      )}</tbody></table></div>`
    : html`<p class="small muted">No saved backups yet.${empty ? ' The first one is saved once you add some data.' : ''}</p>`
}
<form class="form" method="post" action="/settings/restore" enctype="multipart/form-data" data-confirm="Replace everything with this backup? Your current data is saved as a backup first.">
<div class="field"><label for="backup">Restore from a file</label>
<input class="input file" type="file" id="backup" name="backup" accept=".json,application/json" required>
<p class="hint">A JSON backup downloaded from Self Centered. It replaces all of your accounts, income, goals, checklists and health data.</p></div>
<label class="choice" style="align-self: flex-start"><input type="checkbox" name="confirm" value="yes" required> Replace everything with this backup</label>
<div class="form-actions"><button class="btn" type="submit">Restore</button></div>
</form>
</section>`;
}

export function settingsPage(ctx, { empty, counts, backups = [], passwordErrors = [], restoreErrors = [] }) {
  const mode = ctx.config.auth === 'off' ? 'off' : ctx.config.envPassword ? 'env' : 'app';
  const body = html`${pageHead({ title: 'Settings' })}

<form class="card form" method="post" action="/settings">
<h2 class="eyebrow">Display</h2>
<fieldset><legend>Appearance</legend>
<div class="choices">${THEMES.map(
    (t) => html`<label class="choice"><input type="radio" name="theme" value="${t.id}"${checked(ctx.theme === t.id)}> ${t.label}</label>`,
  )}</div>
<p class="hint">Saved on this device only, so your phone and laptop can differ.</p></fieldset>
<div class="field" style="max-width: 280px"><label for="currency">Currency</label>
<select class="input select" id="currency" name="currency">${CURRENCIES.map(
    (c) => html`<option value="${c}"${selected(c === ctx.currency)}>${c}</option>`,
  )}</select>
<p class="hint">Only changes how amounts are shown. Nothing is converted.</p></div>
<div class="form-actions"><button class="btn primary" type="submit">Save</button></div>
</form>

<section class="card form" aria-labelledby="pw-title">
<h2 class="eyebrow" id="pw-title">Password</h2>
${mode === 'off' && html`<p class="muted text-pretty">Sign-in is turned off with <code>SC_AUTH=off</code>, so anyone who can reach this server can see your data. Only do this behind a proxy or VPN that handles sign-in.</p>`}
${mode === 'env' && html`<p class="muted text-pretty">Your password comes from the <code>SC_PASSWORD</code> environment variable. Change it there and restart the container.</p>`}
${
  mode === 'app' &&
  html`${errorsBox(passwordErrors)}
<form class="form" method="post" action="/settings/password">
<div class="fields">
<div class="field"><label for="current">Current password</label><input class="input" type="password" id="current" name="current" autocomplete="current-password" required></div>
<div class="field"><label for="password">New password</label><input class="input" type="password" id="password" name="password" autocomplete="new-password" minlength="8" required></div>
<div class="field"><label for="confirm">Type it again</label><input class="input" type="password" id="confirm" name="confirm" autocomplete="new-password" minlength="8" required></div>
</div>
<div class="form-actions"><button class="btn" type="submit">Change password</button>
<span class="small muted">This signs out every other device.</span></div>
</form>`
}
</section>

${backupsSection(ctx, { backups, restoreErrors, empty })}

<section class="card form" aria-labelledby="data-title">
<h2 class="eyebrow" id="data-title">Your data</h2>
<p class="muted text-pretty">Everything lives in one SQLite file, <code>${ctx.config.dbFile}</code>, with backups in <code>${ctx.config.backupDir}</code>. Backing up that folder (the Docker volume) backs up everything.</p>
<p class="small">${counts.accounts} accounts · ${counts.balances} balance entries · ${counts.goals} goals · ${counts.items} recurring items · ${counts.readings} health readings · ${counts.lines} income lines</p>
${empty && html`<form method="post" action="/settings/sample-data" class="form-actions"><button class="btn" type="submit">Load sample data</button></form>`}
</section>

${
  !empty &&
  html`<section class="card form danger-zone" aria-labelledby="erase-title">
<h2 class="eyebrow" id="erase-title">Start over</h2>
<p class="muted text-pretty">Erase every account, balance, income line, goal, checklist item and health reading. Your password, settings and saved backups stay, and a backup of what's erased is saved first.</p>
<form class="form" method="post" action="/settings/erase" data-confirm="Erase all of your data? A backup is saved first.">
<label class="choice" style="align-self: flex-start"><input type="checkbox" name="confirm" value="yes" required> Erase all of my data</label>
<div class="form-actions"><button class="btn danger" type="submit">Erase everything</button></div>
</form>
</section>`
}
<section class="card form" aria-labelledby="about-title">
<h2 class="eyebrow" id="about-title">About</h2>
${versionPanel(ctx, { plain: true })}
<p class="small muted text-pretty">${
    ctx.config.updateCheck
      ? html`Updates are published at <a href="https://github.com/${ctx.config.updateRepo}/releases" target="_blank" rel="noopener noreferrer">github.com/${ctx.config.updateRepo}</a>. The server checks twice a day and sends GitHub only the app's name and version. Set <code>SC_UPDATE_CHECK=off</code> to stop checking.`
      : html`Update checks are off (<code>SC_UPDATE_CHECK=off</code>). Releases are published at <a href="https://github.com/${ctx.config.updateRepo}/releases" target="_blank" rel="noopener noreferrer">github.com/${ctx.config.updateRepo}</a>.`
  }</p>
</section>`;
  return layout(ctx, { title: 'Settings', active: 'settings', body, narrow: true });
}
