import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// The built-in "Health" goal area and checklist category became "Wellness".
// Used by migration 3 and when restoring a backup made before it.
export const RENAME_HEALTH_TO_WELLNESS = `
  UPDATE goals SET area = 'Wellness' WHERE lower(area) = 'health';
  UPDATE checklist_items SET category = 'Wellness' WHERE lower(category) = 'health';
`;

// Each entry upgrades the schema by one version (tracked in PRAGMA
// user_version). Only ever append; never edit a shipped migration.
const MIGRATIONS = [
  `
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE accounts (
    id         INTEGER PRIMARY KEY,
    name       TEXT    NOT NULL,
    note       TEXT    NOT NULL DEFAULT '',
    kind       TEXT    NOT NULL CHECK (kind IN ('asset', 'liability')),
    category   TEXT    NOT NULL DEFAULT 'other',
    closed     INTEGER NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  -- One row per account per date the balance was recorded. Liabilities are
  -- stored as positive amounts owed.
  CREATE TABLE balances (
    id         INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    as_of      TEXT    NOT NULL,
    amount     INTEGER NOT NULL,
    UNIQUE (account_id, as_of)
  );
  CREATE INDEX balances_by_date ON balances (as_of);

  CREATE TABLE goals (
    id            INTEGER PRIMARY KEY,
    title         TEXT    NOT NULL,
    area          TEXT    NOT NULL DEFAULT 'Life',
    start_date    TEXT    NOT NULL,
    target_date   TEXT    NOT NULL,
    measure       TEXT    NOT NULL DEFAULT 'none' CHECK (measure IN ('money', 'count', 'none')),
    source        TEXT    NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'account', 'networth')),
    account_id    INTEGER REFERENCES accounts (id) ON DELETE SET NULL,
    start_value   INTEGER NOT NULL DEFAULT 0,
    target_value  INTEGER NOT NULL DEFAULT 0,
    current_value INTEGER NOT NULL DEFAULT 0,
    unit          TEXT    NOT NULL DEFAULT '',
    notes         TEXT    NOT NULL DEFAULT '',
    done_on       TEXT,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  -- A recurring item comes due every \`every_months\` months, in the months
  -- that line up with \`anchor_month\`, on \`due_day\` (NULL = month end).
  CREATE TABLE checklist_items (
    id           INTEGER PRIMARY KEY,
    title        TEXT    NOT NULL,
    category     TEXT    NOT NULL DEFAULT 'Personal',
    every_months INTEGER NOT NULL DEFAULT 12 CHECK (every_months IN (1, 2, 3, 4, 6, 12)),
    anchor_month INTEGER NOT NULL DEFAULT 1 CHECK (anchor_month BETWEEN 1 AND 12),
    due_day      INTEGER CHECK (due_day BETWEEN 1 AND 31),
    notes        TEXT    NOT NULL DEFAULT '',
    starts_on    TEXT    NOT NULL,
    created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  -- \`period\` is the 'YYYY-MM' month of the occurrence that was completed.
  CREATE TABLE checklist_done (
    item_id INTEGER NOT NULL REFERENCES checklist_items (id) ON DELETE CASCADE,
    period  TEXT    NOT NULL,
    done_on TEXT    NOT NULL,
    PRIMARY KEY (item_id, period)
  );
  `,
  `
  -- Something the person measures over time. A 'pair' holds two numbers
  -- per reading, like blood pressure. target_low/high are their own range.
  CREATE TABLE health_metrics (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL,
    unit        TEXT    NOT NULL DEFAULT '',
    kind        TEXT    NOT NULL DEFAULT 'single' CHECK (kind IN ('single', 'pair')),
    label1      TEXT    NOT NULL DEFAULT '',
    label2      TEXT    NOT NULL DEFAULT '',
    better      TEXT    NOT NULL DEFAULT 'none' CHECK (better IN ('lower', 'higher', 'none')),
    decimals    INTEGER NOT NULL DEFAULT 1 CHECK (decimals BETWEEN 0 AND 2),
    target_low  INTEGER,
    target_high INTEGER,
    archived    INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  -- One reading per measurement per day; values are in hundredths.
  CREATE TABLE health_entries (
    id          INTEGER PRIMARY KEY,
    metric_id   INTEGER NOT NULL REFERENCES health_metrics (id) ON DELETE CASCADE,
    measured_on TEXT    NOT NULL,
    value       INTEGER NOT NULL,
    value2      INTEGER,
    note        TEXT    NOT NULL DEFAULT '',
    UNIQUE (metric_id, measured_on)
  );
  `,
  RENAME_HEALTH_TO_WELLNESS,
  `
  -- One line of the monthly money picture: an income source, a tax, a
  -- paycheck deduction, a set expense, planned everyday spending or savings.
  -- \`amount\` is in hundredths per \`frequency\`; with frequency 'percent' it
  -- is a percent of gross income (1800 = 18%).
  CREATE TABLE budget_lines (
    id         INTEGER PRIMARY KEY,
    kind       TEXT    NOT NULL CHECK (kind IN ('income', 'tax', 'pretax', 'fixed', 'flexible', 'savings')),
    name       TEXT    NOT NULL,
    amount     INTEGER NOT NULL DEFAULT 0,
    frequency  TEXT    NOT NULL DEFAULT 'monthly'
               CHECK (frequency IN ('weekly', 'biweekly', 'semimonthly', 'monthly', 'quarterly', 'yearly', 'percent')),
    is_saving  INTEGER NOT NULL DEFAULT 0,
    note       TEXT    NOT NULL DEFAULT '',
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );
  `,
];

export function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  return db;
}

function migrate(db) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  for (let version = current; version < MIGRATIONS.length; version++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[version]);
      db.exec(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

export function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getSetting(db, key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(db, key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  ).run(key, String(value));
}

export function isEmpty(db) {
  const row = db
    .prepare(
      `SELECT (SELECT count(*) FROM accounts) + (SELECT count(*) FROM goals) + (SELECT count(*) FROM checklist_items)
            + (SELECT count(*) FROM health_metrics) + (SELECT count(*) FROM budget_lines) AS n`,
    )
    .get();
  return row.n === 0;
}
