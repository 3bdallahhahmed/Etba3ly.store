// src/utils/orderNotes.js
// Extracts and updates customer-authored notes stored alongside internal [TAG:...] metadata in orders.notes.

export const SYSTEM_NOTE_TAG_REGEX =
  /\[(?:PARTS|QTY|PROFILE|TIER|QUALITY|LAYER|INFILL|SUPPORTS|MODEL_G|SUPPORT_G|TOTAL_G|DIM|DELIVERY|SHIP_ZONE|SHIP_FEE|ADDRESS|CART|UNIT|SCALE|OVERSIZE|MESH_WARN|DEPOSIT|BALANCE|HOURS|REF|PRINTER|PAYMENT|STORE|UNIT_EGP|DONE_AT|Assigned Hardware|Mode|Deposit|Balance|Time)\s*:[^\]]*\]/gi;

/**
 * Strip bracket characters so values embedded inside [TAG:...] stay safely parseable.
 */
export function sanitizeTagValue(value = '') {
  return String(value ?? '')
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .replace(/[\r\n]+/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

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

/**
 * Extract structured shipping zone, fee, and destination address from an order or raw notes.
 */
export function getShippingDetailsFromOrder(orderOrNotes) {
  const mode = getDeliveryModeFromOrder(orderOrNotes);
  const notes = typeof orderOrNotes === 'object' ? String(orderOrNotes?.notes || '') : String(orderOrNotes || '');
  const zoneMatch = notes.match(/\[SHIP_ZONE:([^\]]+)\]/i);
  const feeMatch = notes.match(/\[SHIP_FEE:([^\]]+)\]/i);
  const addrMatch = notes.match(/\[ADDRESS:([^\]]+)\]/i);

  const rawZone = zoneMatch ? zoneMatch[1].trim() : '';
  const hasSep = rawZone.includes('|');
  const [zoneKey, zoneName] = hasSep
    ? [rawZone.split('|')[0].trim(), rawZone.split('|').slice(1).join('|').trim()]
    : [rawZone.toLowerCase().replace(/[^a-z0-9_]+/g, '_'), rawZone];

  const feeParsed = feeMatch ? parseFloat(feeMatch[1]) : NaN;
  const shippingFee = Number.isFinite(feeParsed) && feeParsed >= 0 ? feeParsed : 0;
  const address = addrMatch ? addrMatch[1].trim() : '';

  return {
    mode,
    zoneKey,
    zoneName,
    shippingFee,
    address
  };
}

/**
 * Replace [DELIVERY:...], [SHIP_ZONE:...], [SHIP_FEE:...], and [ADDRESS:...] tags cleanly.
 */
export function setShippingDetailsInNotes(rawNotes, details = {}) {
  const mode = normalizeDeliveryMode(details.mode || details.deliveryMode || 'pickup');
  let clean = String(rawNotes || '')
    .replace(/\[DELIVERY:[^\]]*\]/gi, '')
    .replace(/\[Mode:[^\]]*\]/gi, '')
    .replace(/\[SHIP_ZONE:[^\]]*\]/gi, '')
    .replace(/\[SHIP_FEE:[^\]]*\]/gi, '')
    .replace(/\[ADDRESS:[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const tags = [`[DELIVERY:${mode}]`];
  if (mode === 'shipping') {
    const zoneKey = sanitizeTagValue(details.zoneKey || '').toLowerCase();
    const zoneName = sanitizeTagValue(details.zoneName || '');
    if (zoneKey || zoneName) {
      tags.push(`[SHIP_ZONE:${zoneKey}${zoneName ? `|${zoneName}` : ''}]`);
    }
    const fee = Number(details.shippingFee);
    if (Number.isFinite(fee) && fee >= 0) {
      tags.push(`[SHIP_FEE:${Math.round(fee * 100) / 100}]`);
    }
    const address = sanitizeTagValue(details.address || '');
    if (address) {
      tags.push(`[ADDRESS:${address}]`);
    }
  }

  return clean ? `${clean} ${tags.join(' ')}` : tags.join(' ');
}

/**
 * Parse compact itemized cart lines stored inside [CART:...] metadata.
 * Format: [CART:<encodeURIComponent(JSON.stringify(items))>]
 */
export function getCartItemsFromOrder(orderOrNotes) {
  const notes = typeof orderOrNotes === 'object' ? String(orderOrNotes?.notes || '') : String(orderOrNotes || '');
  const match = notes.match(/\[CART:([^\]]+)\]/i);
  if (!match || !match[1]) return [];
  try {
    const decoded = decodeURIComponent(match[1]);
    const parsed = JSON.parse(decoded);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Store compact itemized cart summary inside [CART:...].
 */
export function setCartItemsInNotes(rawNotes, items = []) {
  const clean = String(rawNotes || '')
    .replace(/\[CART:[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!Array.isArray(items) || items.length === 0) return clean;
  const compact = items.map((it) => ({
    t: it.kind === 'custom' ? 'c' : 's',
    n: sanitizeTagValue(it.name || 'Item').slice(0, 60),
    q: Math.max(1, parseInt(it.qty, 10) || 1),
    u: Math.round((Number(it.unitPrice) || 0) * 100) / 100,
    d: sanitizeTagValue(it.summary || '').slice(0, 90)
  }));
  const encoded = encodeURIComponent(JSON.stringify(compact));
  return clean ? `${clean} [CART:${encoded}]` : `[CART:${encoded}]`;
}
