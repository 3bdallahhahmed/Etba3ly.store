// src/utils/deliveryUtils.js
// Pure helpers for delivery state initialization, address formatting, and validation.
// Kept separate from DeliveryFields.jsx for clean React Fast Refresh.
import { normalizeShippingZones, resolveShippingZone } from './pricingEngine.js';

export function createInitialDeliveryState(rawZones = null) {
  const zones = normalizeShippingZones(rawZones);
  const firstEnabled = Object.values(zones).find((z) => z.enabled !== false) || zones.alexandria;
  return {
    mode: 'pickup', // 'pickup' | 'shipping'
    zoneKey: firstEnabled?.key || 'alexandria',
    area: '',
    street: '',
  };
}

export function formatDeliveryAddress(state = {}) {
  const area = String(state.area || '').trim();
  const street = String(state.street || '').trim();
  if (area && street) return `${area} - ${street}`;
  return area || street;
}

export function validateDeliveryState(state = {}, rawZones = null) {
  const mode = state?.mode === 'shipping' ? 'shipping' : 'pickup';
  if (mode === 'pickup') {
    return {
      ok: true,
      errors: {},
      mode: 'pickup',
      zoneKey: '',
      zoneName: '',
      shippingFee: 0,
      address: '',
    };
  }

  const zones = normalizeShippingZones(rawZones);
  const zone = resolveShippingZone(zones, state.zoneKey);
  const errors = {};
  const area = String(state.area || '').trim();
  const street = String(state.street || '').trim();

  if (!area) errors.area = 'Please enter your city or district.';
  if (!street) errors.street = 'Please enter your street, building, and apartment.';

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    mode: 'shipping',
    zoneKey: zone.key,
    zoneName: zone.name,
    shippingFee: Number(zone.cost) || 0,
    address: formatDeliveryAddress(state),
  };
}
