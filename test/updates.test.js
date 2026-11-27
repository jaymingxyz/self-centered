import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUpdateChecker, isNewer } from '../src/updates.js';

const REPO = 'jaymingxyz/self-centered';

// A stand-in for GitHub that records what it was asked.
function fakeGitHub(status, body = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (status === 'throw') throw new Error('offline');
    return { status, ok: status >= 200 && status < 300, json: async () => body };
  };
  return { calls, fetchImpl };
}

test('isNewer compares versions and ignores odd tags', () => {
  assert.equal(isNewer('v0.2.0', '0.1.0'), true);
  assert.equal(isNewer('v0.1.1', '0.1.0'), true);
  assert.equal(isNewer('1.0', '0.9.9'), true);
  assert.equal(isNewer('v0.1.0', '0.1.0'), false);
  assert.equal(isNewer('0.0.9', '0.1.0'), false);
  assert.equal(isNewer('nightly', '0.1.0'), false);
});

test('a newer release is reported with its link', async () => {
  const gh = fakeGitHub(200, { tag_name: 'v0.2.0', html_url: `https://github.com/${REPO}/releases/tag/v0.2.0` });
  const checker = createUpdateChecker({ version: '0.1.0', repo: REPO, fetchImpl: gh.fetchImpl });
  assert.equal(checker.state().status, 'pending');
  const s = await checker.check();
  assert.equal(s.status, 'available');
  assert.equal(s.latest, '0.2.0');
  assert.equal(s.url, `https://github.com/${REPO}/releases/tag/v0.2.0`);
  assert.equal(gh.calls[0].url, `https://api.github.com/repos/${REPO}/releases/latest`);
  assert.equal(gh.calls[0].options.headers['User-Agent'], 'self-centered/0.1.0', 'sends only the app name and version');
  assert.ok(checker.checkedRecently());
});

test('the same version, no releases, and failures each have their own state', async () => {
  const same = createUpdateChecker({ version: '0.2.0', repo: REPO, fetchImpl: fakeGitHub(200, { tag_name: 'v0.2.0' }).fetchImpl });
  assert.equal((await same.check()).status, 'current');
  const none = createUpdateChecker({ version: '0.1.0', repo: REPO, fetchImpl: fakeGitHub(404).fetchImpl });
  assert.equal((await none.check()).status, 'none');
  const limited = await createUpdateChecker({ version: '0.1.0', repo: REPO, fetchImpl: fakeGitHub(403).fetchImpl }).check();
  assert.equal(limited.status, 'error');
  assert.match(limited.error, /limiting/);
  const offline = await createUpdateChecker({ version: '0.1.0', repo: REPO, fetchImpl: fakeGitHub('throw').fetchImpl }).check();
  assert.equal(offline.status, 'error');
  assert.match(offline.error, /Couldn't reach GitHub/);
});

test('a link that points somewhere else is replaced with the releases page', async () => {
  const gh = fakeGitHub(200, { tag_name: 'v9.0.0', html_url: 'https://evil.example/download' });
  const s = await createUpdateChecker({ version: '0.1.0', repo: REPO, fetchImpl: gh.fetchImpl }).check();
  assert.equal(s.url, `https://github.com/${REPO}/releases`);
});

test('turned off, or with a bad repository name, it never calls out', async () => {
  for (const options of [{ enabled: false, repo: REPO }, { enabled: true, repo: '../../etc' }]) {
    const gh = fakeGitHub(200, {});
    const checker = createUpdateChecker({ version: '0.1.0', fetchImpl: gh.fetchImpl, ...options });
    assert.equal((await checker.check()).status, 'off');
    assert.equal(gh.calls.length, 0);
  }
});

test('checks that overlap share one request', async () => {
  const gh = fakeGitHub(200, { tag_name: 'v0.1.0' });
  const checker = createUpdateChecker({ version: '0.1.0', repo: REPO, fetchImpl: gh.fetchImpl });
  await Promise.all([checker.check(), checker.check(), checker.check()]);
  assert.equal(gh.calls.length, 1);
});
