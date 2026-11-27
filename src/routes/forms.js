import { isValidDate } from '../lib/dates.js';
import { parseAmount } from '../lib/money.js';

// Reads and validates submitted form fields, collecting friendly error
// messages instead of throwing so the form can be shown again.
export class FormReader {
  constructor(form) {
    this.form = form ?? new URLSearchParams();
    this.errors = [];
  }

  raw(name) {
    return (this.form.get(name) ?? '').trim();
  }

  text(name, label, { required = false, max = 200 } = {}) {
    const value = this.raw(name).slice(0, max);
    if (required && !value) this.errors.push(`${label} can't be empty.`);
    return value;
  }

  choice(name, label, options, fallback) {
    const value = this.raw(name);
    if (options.includes(value)) return value;
    if (fallback !== undefined) return fallback;
    this.errors.push(`Pick a ${label.toLowerCase()}.`);
    return options[0];
  }

  date(name, label, { required = true } = {}) {
    const value = this.raw(name);
    if (!value && !required) return null;
    if (!isValidDate(value)) {
      this.errors.push(`${label} needs a valid date.`);
      return null;
    }
    return value;
  }

  amount(name, label, { required = false } = {}) {
    const value = parseAmount(this.raw(name));
    if (value === null && required) this.errors.push(`${label} needs a number.`);
    return value;
  }

  int(name, label, { min, max, required = false } = {}) {
    const text = this.raw(name);
    if (!text && !required) return null;
    const n = Number(text);
    if (!Number.isInteger(n) || n < min || n > max) {
      this.errors.push(`${label} must be a whole number from ${min} to ${max}.`);
      return null;
    }
    return n;
  }

  get ok() {
    return this.errors.length === 0;
  }
}

export function idParam(ctx) {
  const id = Number(ctx.params.id);
  return Number.isInteger(id) && id > 0 ? id : -1;
}
