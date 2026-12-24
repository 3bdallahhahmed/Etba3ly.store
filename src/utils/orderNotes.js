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
