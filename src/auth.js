import crypto from 'node:crypto';
import { getSetting, setSetting } from './db.js';

// Single-user sign-in. The password is either SC_PASSWORD from the
// environment or one chosen on first run (stored as a scrypt hash).
// Sessions are stateless signed cookies; changing the password rotates the
// signing secret, which signs every device out.

export const SESSION_COOKIE = 'sc_session';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  if (!stored) return false;
  const [alg, saltHex, hashHex] = stored.split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

export function sessionSecret(db) {
  let secret = getSetting(db, 'session_secret');
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    setSetting(db, 'session_secret', secret);
  }
  return secret;
}

export function rotateSessionSecret(db) {
  setSetting(db, 'session_secret', crypto.randomBytes(32).toString('hex'));
}

function sign(secret, payload) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createSessionToken(secret, days) {
  const expires = Date.now() + days * 86400000;
  const payload = String(expires);
  return `${payload}.${sign(secret, payload)}`;
}

export function isValidSessionToken(secret, token) {
  if (!token) return false;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return false;
  const expected = sign(secret, payload);
  if (expected.length !== signature.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) return false;
  return Number(payload) > Date.now();
}

export function storedPasswordHash(db) {
  return getSetting(db, 'password_hash');
}

// Slows down password guessing: 10 failed attempts per address per 15 minutes.
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

export function isRateLimited(ip) {
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < Date.now()) return false;
  return entry.count >= MAX_FAILURES;
}

export function recordFailure(ip) {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < now) attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  else entry.count += 1;
}

export function clearFailures(ip) {
  attempts.delete(ip);
}
