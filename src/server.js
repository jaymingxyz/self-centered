import http from 'node:http';
import { createApp } from './app.js';
import { runDailyBackup } from './backup.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { today } from './lib/dates.js';
import { createUpdateChecker } from './updates.js';

const config = loadConfig();
const db = openDatabase(config.dbFile);
const updates = createUpdateChecker({ version: config.version, repo: config.updateRepo, enabled: config.updateCheck });
updates.start();
const server = http.createServer(createApp({ db, config, updates }));

function dailyBackup() {
  try {
    const name = runDailyBackup(config, db, today());
    if (name) console.log(`Saved daily backup ${name}`);
  } catch (err) {
    console.error('The daily backup failed:', err);
  }
}
dailyBackup();
setInterval(dailyBackup, 60 * 60 * 1000).unref();

server.listen(config.port, config.host, () => {
  console.log(`Self Centered ${config.version} is running on http://${config.host}:${config.port}`);
  console.log(`Data file: ${config.dbFile}`);
  if (config.auth === 'off') console.warn('Sign-in is turned off (SC_AUTH=off). Anyone who can reach this port can see your data.');
  else if (config.envPassword) console.log('Sign-in uses the password from SC_PASSWORD.');
});

function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
