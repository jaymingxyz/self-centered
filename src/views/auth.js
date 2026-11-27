import { html } from '../lib/html.js';
import { brand, head, htmlOpen } from './layout.js';
import { errorsBox, hidden } from './ui.js';

function shell(ctx, title, body) {
  return html`<!doctype html>
${htmlOpen(ctx.theme)}
<head>${head(ctx.config, title, ctx.theme)}</head>
<body>
<main class="auth">
<section class="card">
${brand()}
${body}
</section>
</main>
${ctx.flash && html`<div class="flash" role="status">${ctx.flash}</div>`}
</body>
</html>`;
}

export function loginPage(ctx, { error, next }) {
  return shell(
    ctx,
    'Sign in',
    html`<div class="field"><h1 class="heading">Welcome back</h1><p class="muted">Enter your password to see your dashboard.</p></div>
${error && errorsBox([error])}
<form class="form" method="post" action="/login">
${hidden('next', next || '/')}
<div class="field">
<label for="password">Password</label>
<input class="input" id="password" name="password" type="password" autocomplete="current-password" required autofocus>
</div>
<button class="btn primary block" type="submit">Sign in</button>
</form>`,
  );
}

export function setupPage(ctx, { errors }) {
  return shell(
    ctx,
    'Set a password',
    html`<div class="field"><h1 class="heading">Choose a password</h1>
<p class="muted text-pretty">Self Centered holds your finances, so it asks for a password on every new device. You'll only have to set this once.</p></div>
${errorsBox(errors)}
<form class="form" method="post" action="/setup">
<div class="field">
<label for="password">Password</label>
<input class="input" id="password" name="password" type="password" autocomplete="new-password" minlength="8" required autofocus>
<p class="hint">At least 8 characters.</p>
</div>
<div class="field">
<label for="confirm">Type it again</label>
<input class="input" id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="8" required>
</div>
<button class="btn primary block" type="submit">Save and continue</button>
</form>`,
  );
}
