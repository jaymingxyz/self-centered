import { addDays } from '../lib/dates.js';

// Measurements the person chooses to track. Presets only fill in the form;
// no ranges are built in, because a healthy range is personal and belongs
// to the person (or their doctor), not the app.
export const PRESETS = [
  { id: 'weight', name: 'Weight', unit: 'lb', kind: 'single', better: 'none', decimals: 1 },
  { id: 'resting-hr', name: 'Resting heart rate', unit: 'bpm', kind: 'single', better: 'lower', decimals: 0 },
  { id: 'blood-pressure', name: 'Blood pressure', unit: 'mmHg', kind: 'pair', label1: 'Systolic', label2: 'Diastolic', better: 'lower', decimals: 0 },
  { id: 'sleep', name: 'Sleep', unit: 'hours', kind: 'single', better: 'higher', decimals: 1 },
  { id: 'steps', name: 'Daily steps', unit: 'steps', kind: 'single', better: 'higher', decimals: 0 },
  { id: 'body-fat', name: 'Body fat', unit: '%', kind: 'single', better: 'none', decimals: 1 },
  { id: 'a1c', name: 'A1C', unit: '%', kind: 'single', better: 'lower', decimals: 1 },
  { id: 'ldl', name: 'LDL cholesterol', unit: 'mg/dL', kind: 'single', better: 'lower', decimals: 0 },
];

export const BETTER = [
  { id: 'lower', label: 'Lower is better' },
  { id: 'higher', label: 'Higher is better' },
  { id: 'none', label: 'Neither' },
];

export const HEALTH_RANGES = [
  { id: '3m', label: '3M', days: 91, title: 'last 3 months' },
  { id: '6m', label: '6M', days: 182, title: 'last 6 months' },
  { id: '1y', label: '1Y', days: 365, title: 'last 12 months' },
  { id: 'all', label: 'All', days: Infinity, title: 'all time' },
];

const formats = new Map();

export function fmtValue(metric, hundredths) {
  const d = metric.decimals;
  if (!formats.has(d)) formats.set(d, new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
  return formats.get(d).format(hundredths / 100);
}

// "176.4 lb", "118/77 mmHg"
export function fmtReading(metric, entry, { unit = true } = {}) {
  const main =
    metric.kind === 'pair' && entry.value2 !== null && entry.value2 !== undefined
      ? `${fmtValue(metric, entry.value)}/${fmtValue(metric, entry.value2)}`
      : fmtValue(metric, entry.value);
  return unit && metric.unit ? `${main} ${metric.unit}` : main;
}

// Where a reading sits against the person's own range. For pairs the range
// applies to the first number (systolic, for blood pressure).
export function rangeStatus(metric, value) {
  const hasLow = metric.target_low !== null && metric.target_low !== undefined;
  const hasHigh = metric.target_high !== null && metric.target_high !== undefined;
  if (!hasLow && !hasHigh) return null;
  if (hasLow && value < metric.target_low) return 'below';
  if (hasHigh && value > metric.target_high) return 'above';
  return 'in';
}

export const STATUS_LABEL = { in: 'In range', above: 'Above range', below: 'Below range' };

// Whether a change is good news, given which direction is better.
export function changeTone(metric, delta) {
  if (!delta || metric.better === 'none') return 'flat';
  return delta < 0 === (metric.better === 'lower') ? 'good' : 'bad';
}

function latestOnOrBefore(entries, date) {
  let found = null;
  for (const e of entries) {
    if (e.measured_on > date) break;
    found = e;
  }
  return found;
}

export function loadHealth(db, today) {
  const metrics = db.prepare('SELECT * FROM health_metrics ORDER BY archived, id').all();
  const entries = db.prepare('SELECT * FROM health_entries ORDER BY measured_on, id').all();
  const byId = new Map(metrics.map((m) => [m.id, { ...m, entries: [] }]));
  for (const e of entries) byId.get(e.metric_id)?.entries.push(e);
  for (const m of byId.values()) {
    m.latest = m.entries[m.entries.length - 1] ?? null;
    m.previous = m.entries[m.entries.length - 2] ?? null;
    m.change = m.latest && m.previous ? m.latest.value - m.previous.value : null;
    m.status = m.latest ? rangeStatus(m, m.latest.value) : null;
    // Change against the reading that stood 30 days and a year ago.
    m.changes = [30, 365].map((days) => {
      const then = latestOnOrBefore(m.entries, addDays(today, -days));
      return { days, since: then, delta: then && m.latest && then !== m.latest ? m.latest.value - then.value : null };
    });
  }
  return [...byId.values()];
}

export function entriesSince(metric, from) {
  return metric.entries.filter((e) => e.measured_on >= from);
}
