import { html } from '../lib/html.js';
import { icon } from './ui.js';
import { versionPanel } from './version.js';

const NAV = [
  { id: 'overview', label: 'Overview', href: '/' },
  { id: 'wealth', label: 'Wealth', href: '/wealth' },
  { id: 'income', label: 'Income', href: '/income' },
  { id: 'wellness', label: 'Wellness', href: '/wellness' },
  { id: 'timeline', label: 'Timeline', href: '/timeline' },
  { id: 'checklists', label: 'Checklists', href: '/checklists' },
];

export const THEMES = [
  { id: 'system', label: 'Match this device' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

// The opening <html> tag. Without a data-theme the stylesheet follows the
// device's light or dark preference.
export function htmlOpen(theme) {
  return theme === 'light' || theme === 'dark' ? html`<html lang="en" data-theme="${theme}">` : html`<html lang="en">`;
}

export function head(config, title, theme = 'system') {
  const scheme = theme === 'light' || theme === 'dark' ? theme : 'light dark';
  return html`<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="${scheme}">
<title>${title ? `${title} · Self Centered` : 'Self Centered'}</title>
<link rel="icon" href="/static/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/static/app.css?v=${config.version}">
<script src="/static/app.js?v=${config.version}" defer></script>`;
}

export function brand() {
  return html`<a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><span></span></span>Self Centered</a>`;
}

export function layout(ctx, { title, active, body, narrow = false }) {
  const signedIn = ctx.authState === 'in';
  return html`<!doctype html>
${htmlOpen(ctx.theme)}
<head>
${head(ctx.config, title, ctx.theme)}
</head>
<body>
<a class="visually-hidden" href="#main">Skip to content</a>
<div class="shell">
<header class="sidebar">
${brand()}
<nav class="nav" aria-label="Main">
${NAV.map(
  (n) => html`<a class="nav-link" href="${n.href}"${n.id === active ? html` aria-current="page"` : ''}>${icon(n.id)}<span>${n.label}</span></a>`,
)}
</nav>
<div class="sidebar-foot">
<a class="nav-link" href="/settings"${active === 'settings' ? html` aria-current="page"` : ''}>${icon('settings')}<span>Settings</span></a>
${signedIn &&
html`<form method="post" action="/logout" class="inline-form"><button class="nav-link" type="submit" aria-label="Sign out">${icon('signout')}<span>Sign out</span></button></form>`}
${versionPanel(ctx)}
</div>
</header>
<main class="main" id="main">
<div class="page${narrow ? ' narrow' : ''}">
${body}
</div>
</main>
</div>
${ctx.flash && html`<div class="flash" role="status">${ctx.flash}</div>`}
</body>
</html>`;
}

export function pageHead({ kicker, title, actions }) {
  return html`<header class="page-head">
<div>${kicker && html`<p class="kicker">${kicker}</p>`}<h1 class="page-title">${title}</h1></div>
${actions && html`<div class="actions">${actions}</div>`}
</header>`;
}
