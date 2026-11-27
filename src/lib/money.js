// Money and measured values are stored as integers in hundredths
// (cents for money, hundredths for counts) so sums never drift.

const formatters = new Map();

function formatter(currency, compact) {
  const key = `${currency}:${compact}`;
  if (!formatters.has(key)) {
    formatters.set(
      key,
      new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: compact ? 1 : 0,
        notation: compact ? 'compact' : 'standard',
      }),
    );
  }
  return formatters.get(key);
}

export function fmtMoney(cents, currency = 'USD', { compact = false } = {}) {
  if (cents === null || cents === undefined) return '';
  return formatter(currency, compact).format(Math.round(cents / 100));
}

export function fmtCount(hundredths) {
  const n = hundredths / 100;
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

// Accepts "1,234.56", "$1234", "-50" and returns hundredths, or null when
// the field is blank or not a number.
export function parseAmount(input) {
  if (input === null || input === undefined) return null;
  const cleaned = String(input).replace(/[^0-9.\-]/g, '');
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

// Hundredths to a plain editable string: 642000 -> "6420", 1050 -> "10.50".
export function editable(hundredths) {
  if (hundredths === null || hundredths === undefined) return '';
  const n = hundredths / 100;
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export function currencySymbol(currency) {
  const part = formatter(currency, false)
    .formatToParts(0)
    .find((p) => p.type === 'currency');
  return part ? part.value : currency;
}

export const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'NZD', 'CHF', 'JPY', 'SEK', 'NOK', 'DKK', 'INR', 'MXN', 'BRL', 'ZAR', 'SGD'];
