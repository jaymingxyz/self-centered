import crypto from 'node:crypto';
import * as auth from '../auth.js';
import { setSetting } from '../db.js';
import { loginPage, setupPage } from '../views/auth.js';

function safeNext(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/';
}

function startSession(ctx) {
  const token = auth.createSessionToken(auth.sessionSecret(ctx.db), ctx.config.sessionDays);
  ctx.setCookie(auth.SESSION_COOKIE, token, { maxAge: ctx.config.sessionDays * 86400 });
}

export default function routes(route) {
  route(
    'GET',
    '/login',
    (ctx) => {
      if (ctx.authState === 'setup') return { redirect: '/setup' };
      if (ctx.authState !== 'out') return { redirect: '/' };
      return loginPage(ctx, { next: safeNext(ctx.query.get('next')) });
    },
    { public: true },
  );

  route(
    'POST',
    '/login',
    (ctx) => {
      if (ctx.authState !== 'out') return { redirect: '/' };
      const next = safeNext(ctx.form.get('next'));
      if (auth.isRateLimited(ctx.ip)) {
        return { status: 429, html: loginPage(ctx, { next, error: 'Too many wrong passwords. Wait 15 minutes and try again.' }) };
      }
      const password = ctx.form.get('password') || '';
      const hash = ctx.config.envPassword ? null : auth.storedPasswordHash(ctx.db);
      const ok = ctx.config.envPassword ? safeEqual(password, ctx.config.envPassword) : auth.verifyPassword(password, hash);
      if (!ok) {
        auth.recordFailure(ctx.ip);
        return { status: 401, html: loginPage(ctx, { next, error: "That password didn't match." }) };
      }
      auth.clearFailures(ctx.ip);
      startSession(ctx);
      return { redirect: next };
    },
    { public: true },
  );

  route(
    'POST',
    '/logout',
    (ctx) => {
      ctx.setCookie(auth.SESSION_COOKIE, '', { maxAge: 0 });
      ctx.setFlash('Signed out.');
      return { redirect: '/login' };
    },
    { public: true },
  );

  route(
    'GET',
    '/setup',
    (ctx) => (ctx.authState === 'setup' ? setupPage(ctx, {}) : { redirect: '/' }),
    { public: true },
  );

  route(
    'POST',
    '/setup',
    (ctx) => {
      if (ctx.authState !== 'setup') return { redirect: '/' };
      const password = ctx.form.get('password') || '';
      const errors = passwordErrors(password, ctx.form.get('confirm') || '');
      if (errors.length) return { status: 400, html: setupPage(ctx, { errors }) };
      setSetting(ctx.db, 'password_hash', auth.hashPassword(password));
      auth.rotateSessionSecret(ctx.db);
      startSession(ctx);
      ctx.setFlash('Password saved. Welcome to Self Centered.');
      return { redirect: '/' };
    },
    { public: true },
  );
}

export function passwordErrors(password, confirm) {
  const errors = [];
  if (password.length < 8) errors.push('Use at least 8 characters.');
  if (password !== confirm) errors.push("The two passwords don't match.");
  return errors;
}

// Compares digests so the check takes the same time whatever the input.
function safeEqual(a, b) {
  const digest = (s) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
}
