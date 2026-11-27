import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';

// Boots the real app against an in-memory database and walks through
// first-run setup, sample data and every page.

let server;
let base;
const jar = new Map();

// A stand-in update checker whose answer each test can set.
let updateState = { status: 'off' };
const updates = {
  state: () => updateState,
  check: async () => updateState,
  checkedRecently: () => false,
};

async function request(method, path, form, headers = {}) {
  const multipart = form instanceof FormData;
  const res = await fetch(base + path, {
    method,
    redirect: 'manual',
    headers: {
      cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
      ...(form && !multipart && { 'content-type': 'application/x-www-form-urlencoded' }),
      ...headers,
    },
    body: multipart ? form : form ? new URLSearchParams(form).toString() : undefined,
  });
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(';');
    const [k, v] = pair.split('=');
    if (/Max-Age=0/.test(c)) jar.delete(k);
    else jar.set(k, v);
  }
  return { status: res.status, location: res.headers.get('location'), text: await res.text(), type: res.headers.get('content-type') };
}

before(async () => {
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-app-'));
  const config = { ...loadConfig({}), dbFile: ':memory:', backupDir };
  const db = openDatabase(':memory:');
  server = http.createServer(createApp({ db, config, updates }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('first run asks for a password, then signs in', async () => {
  const home = await request('GET', '/');
  assert.equal(home.status, 303);
  assert.equal(home.location, '/setup');

  const short = await request('POST', '/setup', { password: 'short', confirm: 'short' });
  assert.equal(short.status, 400);

  const setup = await request('POST', '/setup', { password: 'correct horse', confirm: 'correct horse' });
  assert.equal(setup.status, 303);
  assert.ok(jar.has('sc_session'));

  const welcome = await request('GET', '/');
  assert.equal(welcome.status, 200);
  assert.match(welcome.text, /Let's set things up/);
});

test('forms from other sites are rejected', async () => {
  const res = await request('POST', '/settings/sample-data', {}, { origin: 'https://evil.example' });
  assert.equal(res.status, 403);
});

test('every page renders with sample data', async () => {
  const load = await request('POST', '/settings/sample-data', {});
  assert.equal(load.status, 303);

  const pages = [
    '/',
    '/wealth',
    '/wealth?range=all',
    '/wealth?range=6m',
    '/wealth/update',
    '/accounts/new',
    '/accounts/1',
    '/timeline',
    '/timeline?range=1y',
    '/timeline?range=all&area=Wellness',
    '/timeline?goal=3',
    '/goals/new',
    '/goals/2/edit',
    '/checklists',
    '/checklists?year=2025',
    '/checklists/new',
    '/checklists/8',
    '/settings',
    '/income',
    '/income?view=post',
    '/income/lines/new',
    '/income/lines/new?kind=pretax',
    '/income/lines/1',
    '/wellness',
    '/wellness/log',
    '/wellness/log?metric=4',
    '/wellness/metrics/new',
    '/wellness/metrics/new?preset=blood-pressure',
    '/wellness/metrics/1',
    '/wellness/metrics/4?range=all&all=1',
    '/wellness/metrics/3?range=3m',
  ];
  for (const path of pages) {
    const res = await request('GET', path);
    assert.equal(res.status, 200, `${path} returned ${res.status}`);
    assert.doesNotMatch(res.text, /undefined|NaN|\[object Object\]/, `${path} has a rendering slip`);
  }
});

test('old Financials links lead to Wealth', async () => {
  const old = await request('GET', '/financials?range=all');
  assert.equal(old.status, 303);
  assert.equal(old.location, '/wealth?range=all');
  assert.equal((await request('GET', '/financials/update')).location, '/wealth/update');
  const page = await request('GET', '/wealth');
  assert.match(page.text, /<h1 class="page-title">Wealth<\/h1>/);
  assert.doesNotMatch(page.text, /Financials/);
});

test('missing records give a 404', async () => {
  assert.equal((await request('GET', '/accounts/999')).status, 404);
  assert.equal((await request('GET', '/goals/999/edit')).status, 404);
  assert.equal((await request('GET', '/nope')).status, 404);
});

test('balances, goals and checklist items can be changed', async () => {
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const bal = await request('POST', '/wealth/update', { as_of: iso, bal_1: '7,000' });
  assert.equal(bal.status, 303);
  assert.match((await request('GET', '/wealth')).text, /\$7,000/);

  const bad = await request('POST', '/goals', { title: '', area: 'Money', start_date: iso, target_date: iso, measure: 'none' });
  assert.equal(bad.status, 400);
  assert.match(bad.text, /can&#39;t be empty/);

  const goal = await request('POST', '/goals', {
    title: 'Read 12 books',
    area: 'Life',
    start_date: iso,
    target_date: `${today.getFullYear() + 1}-12-31`,
    measure: 'count',
    start_value: '0',
    target_value: '12',
    current_value: '1',
    unit: 'books',
  });
  assert.equal(goal.status, 303);
  const id = goal.location.split('goal=')[1];
  const page = await request('GET', goal.location);
  assert.match(page.text, /1 of 12 books/);

  assert.equal((await request('POST', `/goals/${id}/progress`, { current: '4' })).status, 303);
  assert.match((await request('GET', `/timeline?goal=${id}`)).text, /4 of 12 books/);

  const item = await request('POST', '/checklists', { title: 'Water the plants', category: 'Home and car', every_months: '1', due_day: '' });
  assert.equal(item.status, 303);
  const period = iso.slice(0, 7);
  const toggle = await request('POST', '/checklists/22/toggle', { period, return_to: '/checklists' });
  assert.equal(toggle.status, 303);
  assert.equal(toggle.location, '/checklists');

  const exported = await request('GET', '/settings/export.json');
  assert.match(exported.type, /application\/json/);
  const data = JSON.parse(exported.text);
  assert.ok(data.checklist_done.some((d) => d.item_id === 22 && d.period === period));
});

test('health readings can be logged, checked and archived', async () => {
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const logged = await request('POST', '/wellness/entries', { metric_id: '1', value: '175.2', measured_on: iso, return_to: '/wellness' });
  assert.equal(logged.status, 303);
  assert.equal(logged.location, '/wellness');
  assert.match((await request('GET', '/wellness')).text, /175\.2/);

  const halfPair = await request('POST', '/wellness/entries', { metric_id: '4', value: '117', measured_on: iso });
  assert.equal(halfPair.status, 400);
  assert.match(halfPair.text, /Diastolic needs a number/);
  const pair = await request('POST', '/wellness/entries', { metric_id: '4', value: '117', value2: '76', measured_on: iso });
  assert.equal(pair.location, '/wellness/metrics/4');
  assert.match((await request('GET', '/wellness/metrics/4')).text, /117\/76 mmHg/);

  const badRange = await request('POST', '/wellness/metrics', { name: 'VO2 max', kind: 'single', better: 'higher', decimals: '1', target_low: '50', target_high: '40' });
  assert.equal(badRange.status, 400);
  const created = await request('POST', '/wellness/metrics', { name: 'VO2 max', unit: 'ml/kg/min', kind: 'single', better: 'higher', decimals: '1' });
  assert.equal(created.status, 303);
  const id = /metric=(\d+)/.exec(created.location)[1];
  assert.match((await request('GET', '/wellness')).text, /VO2 max/);

  assert.equal((await request('POST', `/wellness/metrics/${id}/archive`, {})).status, 303);
  const page = (await request('GET', '/wellness')).text;
  assert.match(page, /Archived measurements \(1\)/);
  assert.doesNotMatch(page, /id="metric-${id}"/);
});

test('old Health links lead to Wellness, which lists wellness goals', async () => {
  assert.equal((await request('GET', '/health')).location, '/wellness');
  assert.equal((await request('GET', '/health/metrics/4?range=all')).location, '/wellness/metrics/4?range=all');
  assert.equal((await request('GET', '/health/log?metric=1')).location, '/wellness/log?metric=1');

  await request('POST', '/goals', { title: 'Meditate 100 days', area: 'Wellness', start_date: '2026-01-01', target_date: '2027-06-01', measure: 'none' });
  const page = (await request('GET', '/wellness')).text;
  assert.match(page, /<h1 class="page-title">Wellness<\/h1>/);
  assert.match(page, /Meditate 100 days/, 'new Wellness-area goals show');
  assert.match(page, /Run a half marathon/, 'sample goals are filed under Wellness');
  assert.match(page, /Wellness goals/);
  assert.doesNotMatch(page, /href="\/health/);
});

test('the income visualizer toggles between gross and take-home pay', async () => {
  const pre = (await request('GET', '/income')).text;
  assert.match(pre, /<h1 class="page-title">Income Visualizer<\/h1>/);
  assert.match(pre, /Where your gross income goes/);
  assert.match(pre, /class="slice s-tax"/);
  assert.match(pre, /<a href="\/income\?view=pre" aria-current="true">Pre-tax<\/a>/);

  const post = (await request('GET', '/income?view=post')).text;
  assert.match(post, /Where your take-home pay goes/);
  assert.doesNotMatch(post, /class="slice s-tax"/, 'taxes are not part of take-home pay');
  assert.match(post, /<a href="\/income\?view=post" aria-current="true">Post-tax<\/a>/);

  const badPercent = await request('POST', '/income/lines', { kind: 'fixed', name: 'Rent', amount: '30', frequency: 'percent' });
  assert.equal(badPercent.status, 400);
  assert.match(badPercent.text, /Only taxes and paycheck deductions/);

  const added = await request('POST', '/income/lines', { kind: 'fixed', name: 'Gym', amount: '600', frequency: 'yearly', note: 'Annual plan' });
  assert.equal(added.status, 303);
  const page = (await request('GET', '/income')).text;
  assert.match(page, /Gym<\/a><span class="s">\$600 a year · Annual plan<\/span>/);
  assert.match(page, /<span class="amt">\$50<\/span>/);
});

test('the sidebar shows the version and what the update check found', async () => {
  let page = (await request('GET', '/')).text;
  assert.match(page, /Self Centered <span class="muted">v0\.1\.0<\/span>/);
  assert.match(page, /Update checks are off/);
  const off = await request('POST', '/updates/check', { return_to: '/' });
  assert.equal(off.location, '/');
  assert.match((await request('GET', '/')).text, /Update checks are turned off/);

  updateState = { status: 'current', latest: '0.1.0', checkedAt: Date.now() };
  page = (await request('GET', '/wealth')).text;
  assert.match(page, /Up to date/);
  assert.match(page, /action="\/updates\/check"/);

  updateState = { status: 'available', latest: '0.2.0', url: 'https://github.com/jaymingxyz/self-centered/releases/tag/v0.2.0', checkedAt: Date.now() };
  page = (await request('GET', '/settings')).text;
  assert.match(page, /href="https:\/\/github\.com\/jaymingxyz\/self-centered\/releases\/tag\/v0\.2\.0"[^>]*>Version 0\.2\.0 is out/);
  await request('POST', '/updates/check', { return_to: '/settings' });
  assert.match((await request('GET', '/settings')).text, /Version 0\.2\.0 is available\./);
  updateState = { status: 'off' };
});

test('the theme choice is remembered per device', async () => {
  assert.doesNotMatch((await request('GET', '/settings')).text, /data-theme=/);
  await request('POST', '/settings', { currency: 'USD', theme: 'dark' });
  assert.equal(jar.get('sc_theme'), 'dark');
  assert.match((await request('GET', '/timeline')).text, /<html lang="en" data-theme="dark">/);
  await request('POST', '/settings', { currency: 'USD', theme: 'system' });
  assert.ok(!jar.has('sc_theme'));
});

test('backups can be saved, restored from a file, and undone', async () => {
  const goalsNow = () => request('GET', '/settings/export.json').then((r) => JSON.parse(r.text).goals.length);
  const original = await request('GET', '/settings/export.json');
  const before = JSON.parse(original.text).goals.length;

  assert.equal((await request('POST', '/settings/backups', {})).status, 303);
  const listed = (await request('GET', '/settings')).text;
  const name = /self-centered-\d{4}-\d{2}-\d{2}-\d{6}-manual\.json/.exec(listed)?.[0];
  assert.ok(name, 'the saved backup is listed');
  const download = await request('GET', `/settings/backups/${name}`);
  assert.equal(JSON.parse(download.text).app, 'self-centered');

  await request('POST', '/goals', { title: 'Temporary', area: 'Life', start_date: '2026-01-01', target_date: '2027-01-01', measure: 'none' });
  assert.equal(await goalsNow(), before + 1);

  const garbage = new FormData();
  garbage.set('confirm', 'yes');
  garbage.set('backup', new Blob(['not a backup']), 'notes.txt');
  const rejected = await request('POST', '/settings/restore', garbage);
  assert.equal(rejected.status, 400);
  assert.match(rejected.text, /isn&#39;t valid JSON/);
  assert.equal(await goalsNow(), before + 1, 'a bad file changes nothing');

  const upload = new FormData();
  upload.set('confirm', 'yes');
  upload.set('backup', new Blob([original.text], { type: 'application/json' }), 'backup.json');
  const restored = await request('POST', '/settings/restore', upload);
  assert.equal(restored.status, 303);
  assert.equal(await goalsNow(), before, 'the restore brought back the earlier data');

  const undo = /self-centered-\d{4}-\d{2}-\d{2}-\d{6}-before-restore\.json/.exec((await request('GET', '/settings')).text)?.[0];
  assert.ok(undo, 'a safety backup was saved before restoring');
  assert.equal((await request('POST', `/settings/backups/${undo}/restore`, {})).status, 303);
  assert.equal(await goalsNow(), before + 1, 'restoring the safety backup undoes the restore');

  assert.equal((await request('GET', '/settings/backups/..%2Fself-centered.db')).status, 404);
  assert.equal((await request('POST', `/settings/backups/${name}/delete`, {})).status, 303);
  assert.equal((await request('GET', `/settings/backups/${name}`)).status, 404);
});

test('erasing saves a backup first', async () => {
  const erased = await request('POST', '/settings/erase', { confirm: 'yes' });
  assert.equal(erased.status, 303);
  assert.match((await request('GET', '/')).text, /Let's set things up/);
  const saved = /self-centered-\d{4}-\d{2}-\d{2}-\d{6}-before-erase\.json/.exec((await request('GET', '/settings')).text)?.[0];
  assert.ok(saved);
  await request('POST', `/settings/backups/${saved}/restore`, {});
  assert.doesNotMatch((await request('GET', '/')).text, /Let's set things up/);
});

test('signing out requires the password again', async () => {
  assert.equal((await request('POST', '/logout', {})).status, 303);
  const home = await request('GET', '/wealth');
  assert.equal(home.status, 303);
  assert.equal(home.location, '/login?next=%2Fwealth');
  const wrong = await request('POST', '/login', { password: 'nope', next: '/wealth' });
  assert.equal(wrong.status, 401);
  const right = await request('POST', '/login', { password: 'correct horse', next: '/wealth' });
  assert.equal(right.location, '/wealth');
});
