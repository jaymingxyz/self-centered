import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { BackupError, TABLES, backupFile, exportData, listBackups, parseBackup, restoreData, runDailyBackup, writeBackup } from '../src/backup.js';
import { openDatabase } from '../src/db.js';
import { loadSampleData } from '../src/sample.js';

function tempConfig(keep = 30) {
  return { version: 'test', backupDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sc-backup-')), backupKeep: keep };
}

function sampleDb() {
  const db = openDatabase(':memory:');
  loadSampleData(db, '2026-11-26');
  return db;
}

const count = (db, table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;

test('a backup restores to the same data', () => {
  const source = sampleDb();
  const data = JSON.parse(JSON.stringify(exportData(source, 'test')));
  const target = openDatabase(':memory:');
  restoreData(target, parseBackup(JSON.stringify(data)));
  for (const table of TABLES) {
    assert.equal(count(target, table), count(source, table), table);
  }
  assert.ok(count(target, 'health_entries') > 0, 'sample data includes health readings');
  assert.deepEqual(exportData(target, 'test').goals, exportData(source, 'test').goals);
});

test('a backup from before Health existed still restores', () => {
  const data = exportData(sampleDb(), 'test');
  data.format = 1;
  delete data.health_metrics;
  delete data.health_entries;
  const target = sampleDb();
  restoreData(target, parseBackup(JSON.stringify(data)));
  assert.equal(count(target, 'goals'), data.goals.length);
  assert.equal(count(target, 'health_metrics'), 0);
});

test('Health becomes Wellness in existing databases and older backups', () => {
  // A database saved before the rename picks it up when it next opens.
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sc-migrate-')), 'old.db');
  let db = openDatabase(file);
  db.prepare("INSERT INTO goals (title, area, start_date, target_date) VALUES ('Run a 5K', 'Health', '2026-01-01', '2026-06-01')").run();
  db.prepare("INSERT INTO checklist_items (title, category, starts_on) VALUES ('Dentist', 'health', '2026-01')").run();
  // Wind it back to how a version 2 database looked.
  db.exec('DROP TABLE budget_lines; PRAGMA user_version = 2');
  db.close();
  db = openDatabase(file);
  assert.equal(db.prepare('SELECT area FROM goals').get().area, 'Wellness');
  assert.equal(db.prepare('SELECT category FROM checklist_items').get().category, 'Wellness');
  db.close();

  // A backup from before the rename gets it on restore; a newer one is left as is.
  const data = exportData(sampleDb(), 'test');
  data.goals[0].area = 'Health';
  const target = openDatabase(':memory:');
  restoreData(target, parseBackup(JSON.stringify({ ...data, format: 2 })));
  assert.equal(target.prepare('SELECT area FROM goals WHERE id = ?').get(data.goals[0].id).area, 'Wellness');
  restoreData(target, parseBackup(JSON.stringify(data)));
  assert.equal(target.prepare('SELECT area FROM goals WHERE id = ?').get(data.goals[0].id).area, 'Health');
});

test('a bad backup is rejected and changes nothing', () => {
  const db = sampleDb();
  const before = count(db, 'goals');
  assert.throws(() => parseBackup('not json'), BackupError);
  assert.throws(() => parseBackup('{"app":"other"}'), BackupError);
  assert.throws(() => parseBackup('{"app":"self-centered","format":99}'), /newer version/);

  const data = exportData(db, 'test');
  data.balances.push({ id: 99999, account_id: 4242, as_of: '2026-01-01', amount: 1 });
  assert.throws(() => restoreData(db, data), /balances couldn't be restored/);
  assert.equal(count(db, 'goals'), before);
});

test('daily backups run once a day and old files are pruned', () => {
  const config = tempConfig(3);
  const db = sampleDb();
  assert.equal(runDailyBackup(config, openDatabase(':memory:'), '2026-11-26'), null, 'skips an empty app');
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  assert.ok(runDailyBackup(config, db, iso));
  assert.equal(runDailyBackup(config, db, iso), null, 'second run the same day does nothing');

  for (let i = 0; i < 5; i++) {
    fs.writeFileSync(path.join(config.backupDir, `self-centered-2020-01-0${i + 1}-120000-manual.json`), '{}');
  }
  writeBackup(config, db, 'manual');
  const left = listBackups(config);
  assert.equal(left.length, 3);
  assert.deepEqual(
    left.filter((b) => b.date.startsWith('2020')).map((b) => b.date),
    ['2020-01-05'],
    'only the newest old file survives',
  );
});

test('only backup file names can be read', () => {
  const config = tempConfig();
  fs.writeFileSync(path.join(config.backupDir, 'secret.txt'), 'x');
  assert.equal(backupFile(config, 'secret.txt'), null);
  assert.equal(backupFile(config, '../self-centered.db'), null);
});
