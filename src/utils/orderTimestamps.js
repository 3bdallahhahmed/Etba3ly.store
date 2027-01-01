// src/utils/orderTimestamps.js
// Timezone-safe parsing, formatting, turnaround calculation, buffered local datetime editing,
// and weekly production goal date resolution for orders. Zero emojis.

export const DONE_AT_TAG_REGEX = /\[DONE_AT:([^\]]+)\]/i;

/**
 * Return true when an order status string represents a completed order.
 */
export function isOrderDoneStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  return s === 'done' || s === 'completed' || s === 'delivered';
}

/**
 * Parse a Postgres timestamp (`timestamptz` or UTC `timestamp without time zone`)
 * into a valid JavaScript Date instance, or null if missing/invalid.
 *
 * `orders.createdat` is stored as `timestamp without time zone` written from
 * `new Date().toISOString()` (UTC), so Postgres returns values like
 * "2026-12-29 19:04:02.994" without a trailing "Z". Treating bare timestamps as UTC
 * ensures accurate local display and weekly goal Monday-Sunday bucketing.
 */
export function parseOrderTimestamp(raw) {
  if (!raw) return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  const str = String(raw).trim();
  if (!str) return null;

  let normalized = str;
  // Bare YYYY-MM-DD[ T]HH:mm(:ss(.sss)) without Z or +/-HH:MM offset -> UTC
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(normalized)) {
    normalized = `${normalized.replace(' ', 'T')}Z`;
  } else {
    normalized = normalized.replace(/^(\d{4}-\d{2}-\d{2})\s+/, '$1T');
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Resolve the order's creation Date, or null if unavailable.
 */
export function getOrderCreatedDate(order) {
  if (!order || typeof order !== 'object') return null;
  return parseOrderTimestamp(order.createdat ?? order.created_at);
}

/**
 * Extract fallback [DONE_AT:...] timestamp from notes if present on an unmigrated schema.
 */
export function getCompletedIsoFromNotes(notes = '') {
  const match = String(notes || '').match(DONE_AT_TAG_REGEX);
  return match && match[1] ? match[1].trim() : null;
}

/**
 * Embed or clear fallback [DONE_AT:...] tag in notes (used only when completed_at column is absent).
 */
export function setCompletedIsoInNotes(notes = '', isoOrNull = null) {
  const cleaned = String(notes || '')
    .replace(/\[DONE_AT:[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!isoOrNull) return cleaned;
  return cleaned ? `${cleaned} [DONE_AT:${isoOrNull}]` : `[DONE_AT:${isoOrNull}]`;
}

/**
 * Resolve the order's completion Date.
 * Returns null if the order is not currently in a completed status or has no recorded completion timestamp.
 */
export function getOrderCompletedDate(order) {
  if (!order || typeof order !== 'object') return null;
  if (!isOrderDoneStatus(order.status)) return null;

  const rawCompleted =
    order.completed_at ??
    order.completedat ??
    getCompletedIsoFromNotes(order.notes);

  return parseOrderTimestamp(rawCompleted);
}

/**
 * Resolve the effective Date used by the Weekly Filament Target and Mon-Sun Daily Breakdown:
 * - Only completed orders count toward the weekly grams goal.
 * - Uses Completed At when recorded/edited, falling back to Created At only for legacy completed orders.
 */
export function getOrderWeeklyGoalDate(order) {
  if (!order || typeof order !== 'object') return null;
  if (!isOrderDoneStatus(order.status)) return null;
  return getOrderCompletedDate(order) || getOrderCreatedDate(order);
}

/**
 * Format a Date into a clear, readable local timestamp (e.g. "Dec 29, 2026, 9:04 PM").
 */
export function formatOrderDateTime(dateOrRaw) {
  const d = dateOrRaw instanceof Date ? dateOrRaw : parseOrderTimestamp(dateOrRaw);
  if (!d) return null;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Format elapsed turnaround duration between createdDate and completedDate (e.g. "1d 4h" or "3h 25m").
 */
export function formatTurnaroundDuration(createdDateOrRaw, completedDateOrRaw) {
  const start = createdDateOrRaw instanceof Date ? createdDateOrRaw : parseOrderTimestamp(createdDateOrRaw);
  const end = completedDateOrRaw instanceof Date ? completedDateOrRaw : parseOrderTimestamp(completedDateOrRaw);
  if (!start || !end) return null;

  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 0) return 'Completed before created date';

  const totalMinutes = Math.floor(diffMs / 60000);
  if (totalMinutes < 1) return '< 1m';
  if (totalMinutes < 60) return `${totalMinutes}m`;

  const totalHours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (totalHours < 24) {
    return mins > 0 ? `${totalHours}h ${mins}m` : `${totalHours}h`;
  }

  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}

/**
 * Convert a Date into a local wall-clock string ("YYYY-MM-DDTHH:mm") suitable for
 * buffered `<input type="datetime-local">` editing without timezone shift.
 */
export function toLocalDateTimeInputValue(dateOrRaw) {
  const d = (dateOrRaw instanceof Date ? dateOrRaw : parseOrderTimestamp(dateOrRaw)) || new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const min = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Validate and parse a buffered `<input type="datetime-local">` string ("YYYY-MM-DDTHH:mm")
 * back into a UTC ISO string, returning `{ ok: true, iso, date }` or `{ ok: false, error }`.
 */
export function fromLocalDateTimeInputValue(inputValue) {
  const trimmed = String(inputValue || '').trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) {
    return { ok: false, error: 'Please select a complete date and time.' };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;

  if (year < 2000 || year > 2100) {
    return { ok: false, error: 'Year must be between 2000 and 2100.' };
  }

  const localDate = new Date(year, month - 1, day, hour, minute, second, 0);
  if (
    Number.isNaN(localDate.getTime()) ||
    localDate.getFullYear() !== year ||
    localDate.getMonth() !== month - 1 ||
    localDate.getDate() !== day
  ) {
    return { ok: false, error: 'Invalid calendar date.' };
  }

  return {
    ok: true,
    date: localDate,
    iso: localDate.toISOString(),
  };
}
