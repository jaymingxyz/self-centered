import { html } from '../lib/html.js';
import { brand, head, htmlOpen } from './layout.js';

const TITLES = {
  400: 'Not quite',
  403: 'Not allowed',
  404: 'Not found',
  405: 'Not allowed',
  413: 'Too large',
  500: 'Something broke',
};

export function errorPage(config, status, message, theme = 'system') {
  return html`<!doctype html>
${htmlOpen(theme)}
<head>${head(config, TITLES[status] ?? 'Error', theme)}</head>
<body>
<main class="auth">
<section class="card">
${brand()}
<h1 class="heading">${TITLES[status] ?? 'Error'}</h1>
<p class="muted">${message}</p>
<a class="btn" href="/">Back to the overview</a>
</section>
</main>
</body>
</html>`;
}
