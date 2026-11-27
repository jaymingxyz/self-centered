import fs from 'node:fs';
import { notFound, THEME_COOKIE } from '../app.js';
import * as auth from '../auth.js';
import {
  BackupError,
  TABLES,
  backupFile,
  countRows,
  deleteBackup,
  exportData,
  listBackups,
  parseBackup,
  restoreData,
  writeBackup,
} from '../backup.js';
import { isEmpty, setSetting, transaction } from '../db.js';
import { fmtDate } from '../lib/dates.js';
import { CURRENCIES } from '../lib/money.js';
import { loadSampleData } from '../sample.js';
import { settingsPage } from '../views/settings.js';
import { passwordErrors } from './auth.js';

function counts(db) {
  const n = (table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
  return {
    accounts: n('accounts'),
    balances: n('balances'),
    goals: n('goals'),
    items: n('checklist_items'),
    readings: n('health_entries'),
    lines: n('budget_lines'),
  };
}

function render(ctx, extra = {}) {
  return settingsPage(ctx, {
    empty: isEmpty(ctx.db),
    counts: counts(ctx.db),
    backups: listBackups(ctx.config),
    ...extra,
  });
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

// Restores a parsed backup, saving the current data first so the restore
// itself can be undone from the backup list.
function restore(ctx, text, source) {
  try {
    const data = parseBackup(text);
    const safety = isEmpty(ctx.db) ? null : writeBackup(ctx.config, ctx.db, 'before-restore');
    restoreData(ctx.db, data);
    const c = countRows(data);
    const when = typeof data.exported_at === 'string' ? ` from ${fmtDate(data.exported_at.slice(0, 10))}` : '';
    ctx.setFlash(
      `Restored ${source}${when}: ${plural(c.accounts, 'account')}, ${plural(c.goals, 'goal')}, ${plural(c.items, 'checklist item')}, ${plural(c.metrics, 'health measurement')}.` +
        (safety ? ' Your previous data was saved as a backup first.' : ''),
    );
    return { redirect: '/' };
  } catch (err) {
    if (!(err instanceof BackupError)) throw err;
    return { status: 400, html: render(ctx, { restoreErrors: [err.message] }) };
  }
}

function backupName(ctx) {
  const file = backupFile(ctx.config, ctx.params.name);
  if (!file) throw notFound('That backup');
  return file;
}

export default function routes(route) {
  route('GET', '/settings', (ctx) => render(ctx));

  route('POST', '/settings', (ctx) => {
    const currency = ctx.form.get('currency');
    if (CURRENCIES.includes(currency)) setSetting(ctx.db, 'currency', currency);
    const theme = ctx.form.get('theme');
    if (theme === 'light' || theme === 'dark') ctx.setCookie(THEME_COOKIE, theme, { maxAge: 365 * 86400 });
    else if (theme === 'system') ctx.setCookie(THEME_COOKIE, '', { maxAge: 0 });
    ctx.setFlash('Settings saved.');
    return { redirect: '/settings' };
  });

  route('POST', '/settings/password', (ctx) => {
    if (ctx.config.auth === 'off' || ctx.config.envPassword) return { redirect: '/settings' };
    const current = ctx.form.get('current') || '';
    const password = ctx.form.get('password') || '';
    const errors = [];
    if (!auth.verifyPassword(current, auth.storedPasswordHash(ctx.db))) errors.push("Your current password didn't match.");
    errors.push(...passwordErrors(password, ctx.form.get('confirm') || ''));
    if (errors.length) return { status: 400, html: render(ctx, { passwordErrors: errors }) };
    setSetting(ctx.db, 'password_hash', auth.hashPassword(password));
    auth.rotateSessionSecret(ctx.db);
    const token = auth.createSessionToken(auth.sessionSecret(ctx.db), ctx.config.sessionDays);
    ctx.setCookie(auth.SESSION_COOKIE, token, { maxAge: ctx.config.sessionDays * 86400 });
    ctx.setFlash('Password changed. Other devices will need to sign in again.');
    return { redirect: '/settings' };
  });

  // A fresh backup, straight to the browser.
  route('GET', '/settings/export.json', (ctx) => ({
    download: {
      filename: `self-centered-backup-${ctx.today}.json`,
      type: 'application/json; charset=utf-8',
      body: JSON.stringify(exportData(ctx.db, ctx.config.version), null, 2),
    },
  }));

  route('POST', '/settings/backups', (ctx) => {
    const name = writeBackup(ctx.config, ctx.db, 'manual');
    ctx.setFlash(`Saved ${name}.`);
    return { redirect: '/settings#backups' };
  });

  route('GET', '/settings/backups/:name', (ctx) => ({
    download: {
      filename: ctx.params.name,
      type: 'application/json; charset=utf-8',
      body: fs.readFileSync(backupName(ctx)),
    },
  }));

  route('POST', '/settings/backups/:name/restore', (ctx) => {
    const text = fs.readFileSync(backupName(ctx), 'utf8');
    return restore(ctx, text, 'the saved backup');
  });

  route('POST', '/settings/backups/:name/delete', (ctx) => {
    backupName(ctx);
    deleteBackup(ctx.config, ctx.params.name);
    ctx.setFlash('Backup deleted.');
    return { redirect: '/settings#backups' };
  });

  route('POST', '/settings/restore', (ctx) => {
    const upload = ctx.files.backup;
    if (!upload || !upload.data.length) {
      return { status: 400, html: render(ctx, { restoreErrors: ['Choose a backup file to restore.'] }) };
    }
    if (ctx.form.get('confirm') !== 'yes') {
      return { status: 400, html: render(ctx, { restoreErrors: ['Tick the box to confirm that this replaces everything.'] }) };
    }
    return restore(ctx, upload.data.toString('utf8'), upload.filename ? `“${upload.filename}”` : 'the backup');
  });

  // "Check now" in the sidebar or on Settings. Repeat clicks within a
  // minute reuse the last answer instead of asking GitHub again.
  route('POST', '/updates/check', async (ctx) => {
    const back = ctx.returnTo('/settings');
    if (ctx.updates.state().status === 'off') {
      ctx.setFlash('Update checks are turned off.');
      return { redirect: back };
    }
    const s = ctx.updates.checkedRecently() ? ctx.updates.state() : await ctx.updates.check();
    const messages = {
      available: `Version ${s.latest} is available.`,
      current: `You're on the latest version (${ctx.config.version}).`,
      none: 'No releases have been published yet.',
      error: `Couldn't check for updates: ${s.error}.`,
    };
    ctx.setFlash(messages[s.status] ?? 'Checking for updates…');
    return { redirect: back };
  });

  route('POST', '/settings/sample-data', (ctx) => {
    if (!isEmpty(ctx.db)) {
      ctx.setFlash('Sample data can only be loaded into an empty app.');
      return { redirect: '/settings' };
    }
    loadSampleData(ctx.db, ctx.today);
    ctx.setFlash('Sample data loaded. Erase it in Settings when you’re ready to start for real.');
    return { redirect: '/' };
  });

  route('POST', '/settings/erase', (ctx) => {
    if (ctx.form.get('confirm') !== 'yes') {
      ctx.setFlash('Tick the box to confirm, then try again.');
      return { redirect: '/settings' };
    }
    const safety = isEmpty(ctx.db) ? null : writeBackup(ctx.config, ctx.db, 'before-erase');
    transaction(ctx.db, () => {
      for (const table of [...TABLES].reverse()) ctx.db.prepare(`DELETE FROM ${table}`).run();
    });
    ctx.setFlash(safety ? 'Everything was erased. A backup was saved first, in case you need it.' : 'Everything was erased.');
    return { redirect: '/' };
  });
}
