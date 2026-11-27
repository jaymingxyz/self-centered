// Checks GitHub for a newer release. The server asks a few seconds after it
// starts and then every 12 hours; pages only ever read the last answer, so
// they never wait on GitHub. Only the app's name and version are sent.

const EVERY_MS = 12 * 60 * 60 * 1000;
const TIMEOUT_MS = 10 * 1000;
const RECENT_MS = 60 * 1000;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function parseVersion(value) {
  const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(value ?? '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}

// True only when both look like versions and `latest` is higher, so an odd
// tag name never raises a false alarm.
export function isNewer(latest, current) {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

export function createUpdateChecker({ version, repo, enabled = true, fetchImpl = globalThis.fetch, now = Date.now }) {
  const on = enabled && REPO.test(repo ?? '');
  let state = on ? { status: 'pending' } : { status: 'off' };
  let inflight = null;

  async function ask() {
    try {
      const res = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `self-centered/${version}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 404) return { status: 'none', checkedAt: now() };
      if (!res.ok) {
        const limited = res.status === 403 || res.status === 429;
        return { status: 'error', checkedAt: now(), error: limited ? 'GitHub is limiting checks for now' : `GitHub answered ${res.status}` };
      }
      const body = await res.json();
      const tag = String(body.tag_name ?? '');
      const url =
        typeof body.html_url === 'string' && body.html_url.startsWith(`https://github.com/${repo}/`)
          ? body.html_url
          : `https://github.com/${repo}/releases`;
      return {
        status: isNewer(tag, version) ? 'available' : 'current',
        latest: tag.replace(/^v/, ''),
        url,
        checkedAt: now(),
      };
    } catch {
      return { status: 'error', checkedAt: now(), error: "Couldn't reach GitHub" };
    }
  }

  function check() {
    if (!on) return Promise.resolve(state);
    if (!inflight) {
      inflight = ask().then((result) => {
        state = result;
        inflight = null;
        return state;
      });
    }
    return inflight;
  }

  function start() {
    if (!on) return;
    setTimeout(check, 3000).unref();
    setInterval(check, EVERY_MS).unref();
  }

  return {
    repo,
    start,
    check,
    state: () => state,
    checkedRecently: () => Boolean(state.checkedAt && now() - state.checkedAt < RECENT_MS),
  };
}
