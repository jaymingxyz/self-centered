# Self Centered

A self-hosted, central hub for personal progression: what you own and owe, where your income goes, your wellness, the goals you're working toward, and the recurring chores that keep life running.

- **Wealth:** your accounts and debts, a quick monthly balance update, net worth over time, and monthly snapshots.
- **Income Visualizer:** a donut chart of where a typical month's income goes (taxes, paycheck deductions, set expenses, everyday spending, savings and what's left), with a Pre-tax / Post-tax toggle. Enter each line per paycheck, monthly, yearly or as a percent of gross pay; it also shows your savings rate and whether your savings cover your goals.
- **Wellness:** the measurements you choose to track (weight, resting heart rate, blood pressure, sleep, or anything else) with trend charts and your own target ranges, alongside your checkups and wellness goals.
- **Timeline:** goals with a start and a target date, measured in money (by hand, from an account's balance, or from your net worth), as a count, or by dates alone. Each goal shows whether you're ahead of, on, or behind pace.
- **Checklists:** monthly chores and the every-few-months or yearly items (dentist, taxes, filters), with this month's list, overdue flags and a year-at-a-glance grid.

Everything is stored in one SQLite file on your own server, with daily JSON backups beside it. The only outside request is an update check: twice a day the server asks GitHub for the latest release of [jaymingxyz/self-centered](https://github.com/jaymingxyz/self-centered/releases), sending just the app's name and version. The sidebar shows the result. Set `SC_UPDATE_CHECK=off` to turn it off. It has light and dark themes: by default it follows your device, and Settings can pin either one per device.

## Run it with Docker

```bash
docker compose up -d
```

Then open http://localhost:3000. On first visit you choose a password. To look around before entering anything real, choose **Load sample data** on the welcome screen, then erase it from **Settings** when you're ready to start.

Set `TZ` in `docker-compose.yml` to your time zone (for example `America/Chicago`) so "today" and due dates match your clock.

To run without Compose:

```bash
docker build -t self-centered .
```

```bash
docker run -d --name self-centered -p 3000:3000 -e TZ=America/Chicago -v self-centered-data:/data --restart unless-stopped self-centered
```

The image is built on `node:24-alpine` and works on amd64 and arm64 (Raspberry Pi), since nothing needs compiling.

## Configuration

All settings are environment variables.

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | Port the server listens on inside the container. |
| `TZ` | `UTC` | Your time zone. Decides what "today" is. |
| `SC_PASSWORD` | *(unset)* | Use this password instead of one chosen in the app. |
| `SC_AUTH` | *(unset)* | Set to `off` to turn sign-in off, only if a proxy or VPN in front already handles it. |
| `SC_TRUST_PROXY` | *(unset)* | Set to `true` behind a reverse proxy so HTTPS cookies and client addresses are read from `X-Forwarded-*` headers. |
| `SC_SESSION_DAYS` | `30` | How long a sign-in lasts on a device. |
| `SC_DATA_DIR` | `/data` | Where the database lives. Mount a volume here. |
| `SC_BACKUP_DIR` | `/data/backups` | Where JSON backups are saved. |
| `SC_BACKUP_KEEP` | `30` | How many backup files to keep. `0` turns daily backups off. |
| `SC_UPDATE_CHECK` | *(on)* | Set to `off` to stop checking GitHub for new releases. |
| `SC_UPDATE_REPO` | `jaymingxyz/self-centered` | Which GitHub repository to check for releases, for forks. |

Changing the password in Settings signs every other device out.

## Your data and backups

The database is `/data/self-centered.db` inside the container (the `self-centered-data` volume). Back up that volume and you have everything.

Self Centered also writes JSON backups, a readable copy of every table, to `/data/backups`:

- **Daily:** once a day while the app is running, as long as there's data. The newest 30 files are kept (`SC_BACKUP_KEEP`).
- **Before a restore or an erase:** so either can be undone from the backup list.
- **On demand:** **Back up now** in Settings.

Settings lists the saved backups, where you can download, restore or delete each one. You can also restore from a backup file you downloaded earlier, including onto a fresh install. A restore replaces all accounts, goals, checklists and health data in one step: if anything in the file is invalid, nothing changes. Amounts in the JSON are in hundredths: cents for money.

The backups sit on the same volume as the database, so they protect against mistakes, not a lost disk. Copy them elsewhere now and then:

```bash
docker compose cp self-centered:/data/backups ./self-centered-backups
```

If you mount a host folder instead of a named volume, make sure the container's `node` user (uid 1000) can write to it.

## Updating

```bash
docker compose up -d --build
```

The database schema upgrades itself on start. Back up the volume first.

## Development

Needs Node.js 24 or newer.

```bash
npm install
```

```bash
npm run dev
```

`npm run dev` starts the server on http://localhost:3000 with data in `./data` and restarts on changes. `npm test` runs the tests, and `npm run seed` loads the sample data into an empty database.

How it's put together:

- `src/server.js` starts the server; `src/app.js` handles routing, sign-in, forms and static files.
- `src/db.js` opens the SQLite database (Node's built-in `node:sqlite`) and runs migrations.
- `src/domain/` holds the logic: net worth history, goal pace, and checklist recurrence.
- `src/routes/` has the request handlers and `src/views/` the server-rendered HTML.
- `public/` has the stylesheet and a small script for chart tooltips and form niceties. Every page works without JavaScript.

There are no runtime npm packages besides two font packages (Inter and Space Grotesk), which are served from your own server.
