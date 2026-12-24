// src/utils/partnerVisibility.js
// Resolves which workshop partner is signed in and gates private financial metrics
// on the Devices tab while keeping hours and extruded filament grams public for all.

export function resolveSignedInPartner(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return null;

  if (
    normalized === '3bdallahhahmed@gmail.com' ||
    normalized.includes('3bdallah') ||
    normalized.includes('abdalla')
  ) {
    return 'abdalla';
  }

  if (
    normalized === 'mazenelshazly600@gmail.com' ||
    normalized.includes('mazen')
  ) {
    return 'mazen';
  }

  return null;
}

export function canViewDeviceFinancials(deviceKey, signedInPartner) {
  if (!signedInPartner) return false;
  const key = String(deviceKey || '').trim().toLowerCase();

  let targetPartner = null;
  if (key.includes('abdalla')) targetPartner = 'abdalla';
  else if (key.includes('mazen')) targetPartner = 'mazen';

  return Boolean(targetPartner && targetPartner === signedInPartner);
}
