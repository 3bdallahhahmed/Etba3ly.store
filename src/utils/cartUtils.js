// src/utils/cartUtils.js
// Pure helpers for the unified Ready-Made Store + Custom 3D Print shopping cart.
// Deposit rule: 50% of items subtotal upfront; remaining 50% + delivery fee due on delivery.
import { normalizeShippingZones, resolveShippingZone } from './pricingEngine.js';

export const CART_STORAGE_KEY = 'etba3ly_cart_v1';

export function makeCartItemId(prefix = 'cart') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Add or merge a Ready-Made Store item into the cart array.
 * Items with matching productId + colorSummary + optionKey increment qty.
 */
export function addStoreItemToCart(cart = [], storeItem = {}) {
  const safeCart = Array.isArray(cart) ? [...cart] : [];
  const qtyToAdd = Math.max(1, parseInt(storeItem.qty, 10) || 1);
  const unitPrice = Math.max(0, Number(storeItem.unitPrice) || 0);
  const optionKey = JSON.stringify(storeItem.optionLines || []);
  const colorSummary = String(storeItem.colorSummary || 'Standard').trim();
  const productId = String(storeItem.productId || storeItem.product?.id || '').trim();

  const existingIdx = safeCart.findIndex(
    (item) =>
      item.kind === 'store' &&
      item.productId === productId &&
      item.colorSummary === colorSummary &&
      item.optionKey === optionKey
  );

  if (existingIdx >= 0) {
    const existing = safeCart[existingIdx];
    safeCart[existingIdx] = {
      ...existing,
      qty: Math.min(50, existing.qty + qtyToAdd),
      unitPrice,
    };
    return safeCart;
  }

  safeCart.push({
    id: makeCartItemId('store'),
    kind: 'store',
    productId,
    name: String(storeItem.name || storeItem.product?.name || 'Store Item'),
    qty: Math.min(50, qtyToAdd),
    unitPrice,
    colorSummary,
    optionLines: Array.isArray(storeItem.optionLines) ? storeItem.optionLines : [],
    optionKey,
    thumbnail: storeItem.thumbnail || null,
    art: storeItem.art || storeItem.product?.art || 'cube',
    summary: [colorSummary, ...(storeItem.optionLines || [])].filter(Boolean).join(' · '),
  });
  return safeCart;
}

/**
 * Add a custom 3D print batch (one or more uploaded STL/3MF/archive files or a link) to the cart.
 */
export function addCustomPrintGroupToCart(cart = [], group = {}) {
  const safeCart = Array.isArray(cart) ? [...cart] : [];
  safeCart.push({
    id: makeCartItemId('custom'),
    kind: 'custom',
    name: String(group.name || 'Custom 3D Print'),
    qty: 1,
    unitPrice: Math.max(0, Number(group.totalPrice) || 0),
    weightGrams: Math.max(0, Number(group.weightGrams) || 0),
    modelWeightGrams: Math.max(0, Number(group.modelWeightGrams) || 0),
    supportWeightGrams: Math.max(0, Number(group.supportWeightGrams) || 0),
    printHours: Math.max(0, Number(group.printHours) || 0),
    material: String(group.material || 'PLA'),
    color: String(group.color || 'Standard'),
    tier: String(group.tier || 'standard'),
    layerHeight: Number(group.layerHeight) || 0.2,
    infill: Number(group.infill) || 20,
    enableSupports: group.enableSupports !== false,
    thumbnail: group.thumbnail || null,
    fileLink: String(group.fileLink || ''),
    hasPendingQuote: Boolean(group.hasPendingQuote),
    oversize: Boolean(group.oversize),
    meshWarn: String(group.meshWarn || ''),
    partsMeta: Array.isArray(group.partsMeta) ? group.partsMeta : [],
    // In-memory File handles (not serialized to localStorage)
    files: Array.isArray(group.files) ? group.files : [],
    summary: String(group.summary || `${group.material || 'PLA'} · ${group.color || 'Standard'}`),
  });
  return safeCart;
}

export function updateCartItemQty(cart = [], itemId, nextQty) {
  const clamped = Math.max(1, Math.min(50, parseInt(nextQty, 10) || 1));
  return (Array.isArray(cart) ? cart : []).map((item) =>
    item.id === itemId && item.kind === 'store' ? { ...item, qty: clamped } : item
  );
}

export function removeCartItem(cart = [], itemId) {
  return (Array.isArray(cart) ? cart : []).filter((item) => item.id !== itemId);
}

export function getCartItemCount(cart = []) {
  return (Array.isArray(cart) ? cart : []).reduce(
    (sum, item) => sum + (item.kind === 'custom' ? Math.max(1, Number(item.totalPieces || item.qty) || 1) : Math.max(1, Number(item.qty) || 1)),
    0
  );
}

/**
 * Compute cart subtotal, zone delivery fee, grand total, 50% items deposit,
 * and remaining balance (remaining 50% of items + delivery fee due on delivery).
 */
export function calculateCartTotals(cart = [], deliveryState = {}, shippingZones = null, pricingSettings = {}) {
  const safeCart = Array.isArray(cart) ? cart : [];
  let itemsSubtotal = 0;
  let totalWeightGrams = 0;
  let totalPrintHours = 0;
  let totalPieces = 0;
  let hasPendingQuoteItems = false;

  safeCart.forEach((item) => {
    const qty = Math.max(1, parseInt(item.qty, 10) || 1);
    itemsSubtotal += (Number(item.unitPrice) || 0) * qty;
    if (item.kind === 'custom') {
      totalWeightGrams += Number(item.weightGrams) || 0;
      totalPrintHours += Number(item.printHours) || 0;
      totalPieces += Math.max(1, (item.partsMeta || []).reduce((acc, p) => acc + (Number(p.qty) || 1), 0) || qty);
      if (item.hasPendingQuote) hasPendingQuoteItems = true;
    } else {
      totalPieces += qty;
    }
  });

  itemsSubtotal = Math.round(itemsSubtotal * 100) / 100;
  const mode = deliveryState?.mode === 'shipping' ? 'shipping' : 'pickup';
  const zones = normalizeShippingZones(shippingZones);
  let shippingZone = null;
  let shippingFee = 0;

  if (mode === 'shipping' && safeCart.length > 0) {
    shippingZone = resolveShippingZone(zones, deliveryState?.zoneKey);
    shippingFee = Number(shippingZone.cost) || 0;
  }

  const grandTotal = Math.round((itemsSubtotal + shippingFee) * 100) / 100;
  const depositPct = Number(pricingSettings?.deposit_percentage) || 0.5;
  const depositRequired = Math.ceil(itemsSubtotal * depositPct);
  const remainingBalance = Math.max(0, Math.round((grandTotal - depositRequired) * 100) / 100);

  return {
    itemsSubtotal,
    shippingFee,
    shippingZone,
    deliveryMode: mode,
    grandTotal,
    depositRequired,
    remainingBalance,
    totalWeightGrams: Math.round(totalWeightGrams * 100) / 100,
    totalPrintHours: Math.round(totalPrintHours * 100) / 100,
    totalPieces,
    hasPendingQuoteItems,
  };
}

/**
 * Serialize store items to localStorage (custom items with File handles stay in session memory).
 */
export function saveCartToStorage(cart = []) {
  try {
    if (typeof localStorage === 'undefined') return;
    const storeOnly = (Array.isArray(cart) ? cart : []).filter((it) => it.kind === 'store');
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(storeOnly));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCartFromStorage() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((it) => it && it.kind === 'store') : [];
  } catch {
    return [];
  }
}
