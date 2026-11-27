import { html } from '../lib/html.js';
import { returnField } from './ui.js';

function ago(then, now = Date.now()) {
  const minutes = Math.round((now - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

// The running version and what the last update check found.
export function versionPanel(ctx, { plain = false } = {}) {
  const s = ctx.updates.state();
  // "Checked 2 hours ago · Check now"
  const meta = html`<span class="status-line muted">${s.checkedAt && html`Checked ${ago(s.checkedAt)}<span aria-hidden="true">·</span>`}
<form method="post" action="/updates/check" class="inline-form">${returnField(ctx)}<button class="link-btn" type="submit">Check now</button></form></span>`;
  let status;
  switch (s.status) {
    case 'available':
      status = html`<a class="update-link" href="${s.url}" target="_blank" rel="noopener noreferrer">Version ${s.latest} is out<span aria-hidden="true"> →</span></a>
<span class="muted">See what's new and how to update.</span>`;
      break;
    case 'current':
      status = html`<span class="status-line"><span class="ok-dot" aria-hidden="true"></span>Up to date</span>${meta}`;
      break;
    case 'none':
      status = html`<span class="status-line">No releases published yet</span>${meta}`;
      break;
    case 'error':
      status = html`<span class="status-line">Couldn't check for updates: ${s.error}</span>${meta}`;
      break;
    case 'pending':
      status = html`<span class="status-line muted">Checking for updates…</span>`;
      break;
    default:
      status = html`<span class="status-line muted">Update checks are off</span>`;
  }
  return html`<div class="version${plain ? ' plain' : ''}">
<p class="version-name">Self Centered <span class="muted">v${ctx.config.version}</span></p>
${status}
</div>`;
}
