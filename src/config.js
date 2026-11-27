import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

// Everything is configured through environment variables so the Docker
// image needs no config file. See README.md for the full list.
export function loadConfig(env = process.env) {
  const dataDir = path.resolve(env.SC_DATA_DIR || path.join(ROOT, 'data'));
  let auth = 'password';
  if (['off', 'none', 'false', '0'].includes(String(env.SC_AUTH || '').toLowerCase())) auth = 'off';
  const keep = Number(env.SC_BACKUP_KEEP ?? 30);
  return {
    version: pkg.version,
    host: env.HOST || '0.0.0.0',
    port: Number(env.PORT || 3000),
    dataDir,
    dbFile: env.SC_DB_FILE || path.join(dataDir, 'self-centered.db'),
    // JSON backups live next to the database. Daily ones are kept up to
    // SC_BACKUP_KEEP files in total (0 turns daily backups off).
    backupDir: path.resolve(env.SC_BACKUP_DIR || path.join(dataDir, 'backups')),
    backupKeep: Number.isInteger(keep) && keep >= 0 ? keep : 30,
    auth,
    // When set, this password is used instead of one chosen in the app.
    envPassword: env.SC_PASSWORD || null,
    // Trust X-Forwarded-Proto / X-Forwarded-For from a reverse proxy.
    trustProxy: ['1', 'true', 'yes'].includes(String(env.SC_TRUST_PROXY || '').toLowerCase()),
    sessionDays: Number(env.SC_SESSION_DAYS || 30),
    // Asks GitHub for the latest release twice a day. SC_UPDATE_CHECK=off
    // turns it off; SC_UPDATE_REPO points it at a fork.
    updateCheck: !['off', 'false', '0', 'no'].includes(String(env.SC_UPDATE_CHECK || '').toLowerCase()),
    updateRepo: env.SC_UPDATE_REPO || 'jaymingxyz/self-centered',
  };
}
