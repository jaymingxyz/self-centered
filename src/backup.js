import fs from 'node:fs';
import path from 'node:path';
import { RENAME_HEALTH_TO_WELLNESS, getSetting, isEmpty, setSetting, transaction } from './db.js';
import { CURRENCIES } from './lib/money.js';

// JSON backups: a readable copy of every table. They're written on demand,
// once a day automatically, and just before a restore or an erase, so
// either of those can be undone from the list in Settings.

// Format 2 added the health tables. Format 1 files still restore: their
// health data is simply empty. Format 3 renamed the built-in Health area
// and category to Wellness; older files get the same rename on restore.
// Format 4 added the income lines.
export const FORMAT = 4;
const OPTIONAL = new Set(['health_metrics', 'health_entries', 'budget_lines']);

const COLUMNS = {
  accounts: ['id', 'name', 'note', 'kind', 'category', 'closed', 'created_at'],
  balances: ['id', 'account_id', 'as_of', 'amount'],
  goals: [
    'id', 'title', 'area', 'start_date', 'target_date', 'measure', 'source', 'account_id',
    'start_value', 'target_value', 'current_value', 'unit', 'notes', 'done_on', 'created_at',
  ],
  checklist_items: ['id', 'title', 'category', 'every_months', 'anchor_month', 'due_day', 'notes', 'starts_on', 'created_at'],
  checklist_done: ['item_id', 'period', 'done_on'],
  health_metrics: ['id', 'name', 'unit', 'kind', 'label1', 'label2', 'better', 'decimals', 'target_low', 'target_high', 'archived', 'created_at'],
  health_entries: ['id', 'metric_id', 'measured_on', 'value', 'value2', 'note'],
  budget_lines: ['id', 'kind', 'name', 'amount', 'frequency', 'is_saving', 'note', 'created_at'],
};
// In dependency order: a table only refers to tables before it.
export const TABLES = Object.keys(COLUMNS);
const LABELS = {
  accounts: 'accounts',
  balances: 'balances',
  goals: 'goals',
  checklist_items: 'checklist items',
  checklist_done: 'checklist completions',
  health_metrics: 'health measurements',
  health_entries: 'health readings',
  budget_lines: 'income lines',
};

export const REASONS = {
  daily: 'Daily',
  manual: 'Made by you',
  'before-restore': 'Before a restore',
  'before-erase': 'Before erasing',
};
const NAME = /^self-centered-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(\d{2})-(daily|manual|before-restore|before-erase)\.json$/;

export class BackupError extends Error {}

export function exportData(db, version) {
  const data = {
    app: 'self-centered',
    format: FORMAT,
    version,
    exported_at: new Date().toISOString(),
    note: 'Amounts are in hundredths: cents for money, hundredths for counts.',
    settings: { currency: getSetting(db, 'currency', 'USD') },
  };
  for (const table of TABLES) {
    data[table] = db
      .prepare(`SELECT ${COLUMNS[table].join(', ')} FROM ${table} ORDER BY rowid`)
      .all()
      .map((row) => ({ ...row }));
  }
  return data;
}

export function countRows(data) {
  return {
    accounts: data.accounts.length,
    goals: data.goals.length,
    items: data.checklist_items.length,
    metrics: data.health_metrics.length,
  };
}

// Checks the file is a Self Centered backup this version can read.
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError("That file isn't valid JSON, so it can't be a Self Centered backup.");
  }
  if (!data || typeof data !== 'object' || data.app !== 'self-centered') {
    throw new BackupError("That file isn't a Self Centered backup.");
  }
  if (typeof data.format === 'number' && data.format > FORMAT) {
    throw new BackupError('That backup comes from a newer version of Self Centered. Update the app, then restore it.');
  }
  for (const table of TABLES) {
    if (data[table] === undefined && OPTIONAL.has(table)) data[table] = [];
    if (!Array.isArray(data[table])) throw new BackupError(`That backup is missing its ${LABELS[table]}.`);
  }
  return data;
}

// Replaces everything with the backup's contents in one transaction: if any
// row is rejected, nothing changes. Row ids are kept so links between
// accounts, balances, goals and checklists survive.
export function restoreData(db, data) {
  const statements = new Map();
  const insert = (table, cols) => {
    const key = `${table}:${cols.join(',')}`;
    if (!statements.has(key)) {
      statements.set(key, db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`));
    }
    return statements.get(key);
  };

  transaction(db, () => {
    for (const table of [...TABLES].reverse()) db.prepare(`DELETE FROM ${table}`).run();
    for (const table of TABLES) {
      data[table].forEach((row, i) => {
        const where = `Row ${i + 1} of the ${LABELS[table]}`;
        if (!row || typeof row !== 'object' || Array.isArray(row)) throw new BackupError(`${where} isn't valid.`);
        const cols = COLUMNS[table].filter((c) => row[c] !== undefined);
        const values = cols.map((c) => row[c]);
        if (values.some((v) => v !== null && typeof v !== 'string' && !(typeof v === 'number' && Number.isFinite(v)))) {
          throw new BackupError(`${where} has a value that isn't text or a number.`);
        }
        try {
          insert(table, cols).run(...values);
        } catch (err) {
          throw new BackupError(`${where} couldn't be restored (${err.message}).`);
        }
      });
    }
    if (!(data.format >= 3)) db.exec(RENAME_HEALTH_TO_WELLNESS);
    const currency = data.settings?.currency;
    if (CURRENCIES.includes(currency)) setSetting(db, 'currency', currency);
  });
}

// ---------- Backup files ----------

function stamp(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
  };
}

export function listBackups(config) {
  let names;
  try {
    names = fs.readdirSync(config.backupDir);
  } catch {
    return [];
  }
  return names
    .map((name) => {
      const m = NAME.exec(name);
      if (!m) return null;
      let size = 0;
      try {
        size = fs.statSync(path.join(config.backupDir, name)).size;
      } catch {
        return null;
      }
      return { name, date: m[1], time: `${m[2]}:${m[3]}`, reason: m[5], label: REASONS[m[5]], size };
    })
    .filter(Boolean)
    .sort((a, b) => b.name.localeCompare(a.name));
}

// Keeps the newest `backupKeep` files. A keep of 0 turns daily backups off
// and leaves saved files alone.
function prune(config) {
  if (!(config.backupKeep > 0)) return;
  for (const old of listBackups(config).slice(config.backupKeep)) {
    try {
      fs.unlinkSync(path.join(config.backupDir, old.name));
    } catch (err) {
      console.error(`Couldn't remove old backup ${old.name}:`, err.message);
    }
  }
}

export function writeBackup(config, db, reason) {
  fs.mkdirSync(config.backupDir, { recursive: true });
  const { date, time } = stamp();
  const name = `self-centered-${date}-${time}-${reason}.json`;
  const file = path.join(config.backupDir, name);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(exportData(db, config.version), null, 2));
  fs.renameSync(`${file}.tmp`, file);
  prune(config);
  return name;
}

// Only names that match the backup pattern are ever read or deleted, so a
// request can't reach any other file.
export function backupFile(config, name) {
  if (!NAME.test(name)) return null;
  const file = path.join(config.backupDir, name);
  return fs.existsSync(file) ? file : null;
}

export function deleteBackup(config, name) {
  const file = backupFile(config, name);
  if (file) fs.unlinkSync(file);
  return Boolean(file);
}

// Saves today's backup if there isn't one yet. Runs at startup and hourly.
export function runDailyBackup(config, db, today) {
  if (!(config.backupKeep > 0) || isEmpty(db)) return null;
  if (listBackups(config).some((b) => b.reason === 'daily' && b.date === today)) return null;
  return writeBackup(config, db, 'daily');
}
