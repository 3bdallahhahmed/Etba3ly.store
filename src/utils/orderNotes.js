// src/utils/orderNotes.js
// Extracts and updates customer-authored notes stored alongside internal [TAG:...] metadata in orders.notes.

export const SYSTEM_NOTE_TAG_REGEX =
  /\[(?:PARTS|QTY|PROFILE|TIER|QUALITY|LAYER|INFILL|SUPPORTS|MODEL_G|SUPPORT_G|TOTAL_G|DIM|DELIVERY|DEPOSIT|BALANCE|HOURS|REF|PRINTER|PAYMENT|STORE|UNIT_EGP|Assigned Hardware|Mode|Deposit|Balance|Time)\s*:[^\]]*\]/gi;

/**
 * Return only the customer-written note text from an order object or raw notes string,
 * stripping internal system metadata tags while preserving line breaks.
 */
export function getCleanCustomerNotes(orderOrNotes) {
  if (!orderOrNotes) return '';

  const rawNotes =
    typeof orderOrNotes === 'object'
      ? (orderOrNotes.customer_notes && String(orderOrNotes.customer_notes).trim()
          ? orderOrNotes.customer_notes
          : (orderOrNotes.notes ?? ''))
      : String(orderOrNotes);

  if (!rawNotes) return '';

  const withoutTags = String(rawNotes).replace(SYSTEM_NOTE_TAG_REGEX, '');

  return withoutTags
    .split(/\r?\n/)
    .map((line) => line.replace(/[^\S\r\n]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Replace only the customer-authored text inside a raw notes string while preserving
 * all existing internal [TAG:...] metadata tags.
 */
export function setCustomerNotesInNotes(rawNotes, nextCustomerNotes) {
  const raw = String(rawNotes || '');
  const preservedTags = raw.match(SYSTEM_NOTE_TAG_REGEX) || [];
  const cleanCustomer = String(nextCustomerNotes || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/[^\S\r\n]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!cleanCustomer) {
    return preservedTags.join(' ').trim();
  }
  if (preservedTags.length === 0) {
    return cleanCustomer;
  }
  return `${cleanCustomer} ${preservedTags.join(' ')}`.trim();
}

/**
 * Normalize a delivery mode value to 'shipping' or 'pickup'.
 */
export function normalizeDeliveryMode(mode) {
  const s = String(mode || 'pickup').toLowerCase().trim();
  if (s.includes('ship') || s.includes('deliver')) return 'shipping';
  return 'pickup';
}

/**
 * Return true when an order or raw delivery mode represents shipping/delivery.
 */
export function isShippingDelivery(orderOrMode) {
  if (!orderOrMode) return false;
  if (typeof orderOrMode === 'object') {
    return getDeliveryModeFromOrder(orderOrMode) === 'shipping';
  }
  return normalizeDeliveryMode(orderOrMode) === 'shipping';
}

/**
 * Resolve an order's delivery mode ('shipping' | 'pickup').
 * Prefers the explicit [DELIVERY:...] / [Mode:...] tag in notes over the
 * orders.delivery_mode column default ('pickup') so legacy rows whose column
 * was never written still reflect shipping accurately.
 */
export function getDeliveryModeFromOrder(orderOrNotes) {
  if (!orderOrNotes) return 'pickup';
  if (typeof orderOrNotes === 'object') {
    const notes = String(orderOrNotes.notes || '');
    const match = notes.match(/\[DELIVERY:([^\]]+)\]/i) || notes.match(/\[Mode:\s*([^\]|]+)/i);
    if (match) return normalizeDeliveryMode(match[1]);
    const colVal = orderOrNotes.delivery_mode ?? orderOrNotes.deliverymode;
    if (colVal !== undefined && colVal !== null && String(colVal).trim() !== '') {
      return normalizeDeliveryMode(colVal);
    }
    return 'pickup';
  }
  const match = String(orderOrNotes).match(/\[DELIVERY:([^\]]+)\]/i) || String(orderOrNotes).match(/\[Mode:\s*([^\]|]+)/i);
  if (match) return normalizeDeliveryMode(match[1]);
  return 'pickup';
}

/**
 * Human-readable fulfillment label for UI and emails.
 */
export function formatDeliveryMode(mode) {
  return normalizeDeliveryMode(mode) === 'shipping' ? 'Nationwide Shipping' : 'Pickup';
}

/**
 * Replace any existing [DELIVERY:...] / [Mode:...] tag in notes with the normalized tag.
 */
export function setDeliveryModeInNotes(rawNotes, mode) {
  const normalized = normalizeDeliveryMode(mode);
  const clean = String(rawNotes || '')
    .replace(/\[DELIVERY:[^\]]*\]/gi, '')
    .replace(/\[Mode:[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return clean ? `${clean} [DELIVERY:${normalized}]` : `[DELIVERY:${normalized}]`;
}
