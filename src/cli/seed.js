// Loads the sample data into an empty database: `npm run seed`
// (or `docker compose exec self-centered npm run seed`).
import { loadConfig } from '../config.js';
import { isEmpty, openDatabase } from '../db.js';
import { today } from '../lib/dates.js';
import { loadSampleData } from '../sample.js';

const config = loadConfig();
const db = openDatabase(config.dbFile);
if (!isEmpty(db)) {
  console.error('This database already has data. Sample data only goes into an empty app.');
  db.close();
  process.exit(1);
}
loadSampleData(db, today());
db.close();
console.log(`Loaded sample data into ${config.dbFile}`);
