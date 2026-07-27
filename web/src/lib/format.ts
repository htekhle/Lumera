/** Shared display formatting. Money lives in integer cents everywhere. */

const currency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});
const currencyPrecise = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const decimal = new Intl.NumberFormat('en-US');

export const money = (cents: number | null | undefined, precise = false) => {
  const value = (cents ?? 0) / 100;
  return precise ? currencyPrecise.format(value) : currency.format(value);
};

/** Compact money for dense tiles: $1.2M, $48.5k, $920. */
export function moneyCompact(cents: number | null | undefined): string {
  const value = (cents ?? 0) / 100;
  const sign = value < 0 ? '-' : '';
  const magnitude = Math.abs(value);
  if (magnitude >= 1_000_000) return `${sign}$${(magnitude / 1_000_000).toFixed(1)}M`;
  if (magnitude >= 1_000) return `${sign}$${(magnitude / 1_000).toFixed(1)}k`;
  return `${sign}$${Math.round(magnitude)}`;
}

export const number = (value: number | null | undefined) => decimal.format(value ?? 0);

export const compact = (value: number | null | undefined) => {
  const n = value ?? 0;
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return decimal.format(n);
};

export const percent = (value: number | null | undefined, digits = 0) =>
  `${(value ?? 0).toFixed(digits)}%`;

/** Minutes rendered as `6h 45m` — how clinicians think about caseload time. */
export function duration(minutes: number | null | undefined): string {
  const total = Math.max(0, Math.round(minutes ?? 0));
  const hours = Math.floor(total / 60);
  const remainder = total % 60;
  if (hours === 0) return `${remainder}m`;
  if (remainder === 0) return `${hours}h`;
  return `${hours}h ${remainder}m`;
}

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/** Parses a `YYYY-MM-DD` as a local date — `new Date(str)` would shift the day. */
function parseDate(value: string): Date | null {
  if (!value) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.exec(value);
  if (dateOnly) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDate(value: string | null | undefined): string {
  const date = value ? parseDate(value) : null;
  if (!date) return '—';
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export function formatDateShort(value: string | null | undefined): string {
  const date = value ? parseDate(value) : null;
  if (!date) return '—';
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

export function formatDateTime(value: string | null | undefined): string {
  const date = value ? parseDate(value) : null;
  if (!date) return '—';
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${hour12}:${minutes} ${suffix}`;
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return '—';
  const [rawHours, minutes] = value.split(':');
  const hours = Number(rawHours);
  if (Number.isNaN(hours)) return value;
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${minutes ?? '00'} ${suffix}`;
}

/** "3 days ago", "in 2 weeks" — for deadlines and activity feeds. */
export function relativeDays(value: string | null | undefined): string {
  const date = value ? parseDate(value) : null;
  if (!date) return '—';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(date);
  target.setHours(0, 0, 0, 0);
  const days = Math.round((target.getTime() - today.getTime()) / 86_400_000);

  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  if (days < 0) {
    const past = Math.abs(days);
    if (past < 7) return `${past} days ago`;
    if (past < 30) return `${Math.floor(past / 7)} weeks ago`;
    if (past < 365) return `${Math.floor(past / 30)} months ago`;
    return `${Math.floor(past / 365)} years ago`;
  }
  if (days < 7) return `in ${days} days`;
  if (days < 30) return `in ${Math.floor(days / 7)} weeks`;
  if (days < 365) return `in ${Math.floor(days / 30)} months`;
  return `in ${Math.floor(days / 365)} years`;
}

/** `case_management` → `Case management`. */
export function humanize(value: string | null | undefined): string {
  if (!value) return '—';
  const spaced = value.replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
