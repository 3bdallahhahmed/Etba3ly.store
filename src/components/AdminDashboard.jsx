import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  DEFAULT_PRICING_SETTINGS,
  DEFAULT_MATERIAL_RATES,
  normalizeShippingZones,
  calculateOrderQuote,
  calculatePartnerDistributions,
  makeFilamentKey,
  resolveMaterialRateEntry,
  sanitizeFilamentName,
  serializeFilamentCatalog,
  parseFilamentCatalog,
  getColorHex
} from '../utils/pricingEngine';
import DeviceLiveTelemetry from './DeviceLiveTelemetry';
import AdminStoreManager from './AdminStoreManager';
import { usePrinterLiveMonitor } from '../utils/usePrinterLiveMonitor';
import { DEVICE_TELEMETRY_SETUP_SQL } from '../utils/printerCloudSync';
import MathNumberInput from './MathNumberInput';
import { evaluateMathExpression } from '../utils/mathExpression';
import { parseOrderFiles } from '../utils/orderFiles';
import {
  getCleanCustomerNotes,
  setCustomerNotesInNotes,
  getDeliveryModeFromOrder,
  formatDeliveryMode,
  normalizeDeliveryMode,
  setDeliveryModeInNotes,
  getShippingDetailsFromOrder,
  getCartItemsFromOrder
} from '../utils/orderNotes';
import {
  extractSiteConfigMeta,
  stripSiteConfigMeta,
  saveSiteConfigPatch,
  isOptionalTableAvailable,
  markOptionalTableResult
} from '../utils/siteConfigPersistence';
import {
  resolveSignedInPartner,
  canViewDeviceFinancials
} from '../utils/partnerVisibility';
import {
  isOrderDoneStatus,
  getOrderCreatedDate,
  getOrderCompletedDate,
  getOrderWeeklyGoalDate,
  setCompletedIsoInNotes,
  formatOrderDateTime,
  formatTurnaroundDuration,
  toLocalDateTimeInputValue,
  fromLocalDateTimeInputValue
} from '../utils/orderTimestamps';
import { cleanupOrderAdminNotesForOrders } from '../utils/orderAdminNotes';
import OrderPhotoNotesSection from './OrderPhotoNotesSection';

// ─────────────────────────────────────────────────────────────
// Minimalist Apple HIG Icons (1.5px Stroke, SVG Monochrome)
// ─────────────────────────────────────────────────────────────
const Icons = {
  Apple: () => (
    <svg viewBox="0 0 170 170" width="16" height="16" fill="currentColor">
      <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.16-1.9-14.42-6.08-3.7-3.04-7.59-7.71-11.66-14.01-6.19-9.68-11.08-20.73-14.67-33.15-3.59-12.43-5.39-24.16-5.39-35.18 0-14.89 3.82-27.18 11.45-36.87 7.63-9.69 17.15-14.68 28.56-14.97 4.58 0 9.78 1.15 15.6 3.44 5.82 2.29 9.54 3.49 11.16 3.6 2.01-.22 5.86-1.46 11.55-3.71 5.69-2.26 10.74-3.32 15.16-3.18 11.43.53 20.89 4.67 28.37 12.43-10.03 6.1-15 14.62-14.91 25.56.09 8.64 3.37 16.03 9.85 22.18 6.47 6.14 14.05 9.77 22.73 10.88-2.35 6.94-5.35 14.39-8.99 22.36zM119.22 31.84c0-7.39 2.65-14.35 7.96-20.87 5.3-6.53 11.83-10.45 19.57-11.78.22 1.1.33 2.1.33 3 0 7.39-2.73 14.36-8.2 20.91-5.46 6.55-12.01 10.33-19.66 11.34-.1-.88-.15-1.78-.15-2.71z"/>
    </svg>
  ),
  Lock: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ),
  Orders: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  ),
  Fleet: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 6 2 18 2 18 9" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </svg>
  ),
  Finance: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <line x1="2" y1="10" x2="22" y2="10" />
    </svg>
  ),
  Settings: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
  Gallery: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <polyline points="21 15 16 10 5 21" />
    </svg>
  ),
  ChevronRight: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  ),
  Search: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  ),
  Sun: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  ),
  Moon: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  )
};

// ─────────────────────────────────────────────────────────────
function getAssetPath(file) {
  const clean = (file || "").replace(/^\/+/, "");
  if (typeof window !== "undefined") {
    const p = window.location.pathname.toLowerCase();
    if (p.startsWith("/3d-ejust")) return `/3D-EJUST/${clean}`;
    if (p.startsWith("/etba3ly.store")) return `/Etba3ly.store/${clean}`;
  }
  const base = import.meta.env.BASE_URL || "/";
  return `${base.replace(/\/+$/, "")}/${clean}`;
}

// Printer Helper Functions
// ─────────────────────────────────────────────────────────────
function getPrinterFromNotes(notesOrOrder) {
  if (!notesOrOrder) return null;
  const notes = typeof notesOrOrder === 'object'
    ? (notesOrOrder.notes || notesOrOrder.printer || '')
    : String(notesOrOrder);
  if (typeof notesOrOrder === 'object' && notesOrOrder.printer) {
    const direct = String(notesOrOrder.printer).trim();
    return direct && direct.toLowerCase() !== 'unassigned' ? direct : null;
  }
  const match = notes.match(/\[PRINTER:([^\]]+)\]/i) || notes.match(/\[Assigned Hardware:\s*([^\]]+)\]/i);
  if (!match) return null;
  const resolved = match[1].trim();
  return resolved && resolved.toLowerCase() !== 'unassigned' ? resolved : null;
}

function setPrinterInNotes(notes, printer) {
  const cleanNotes = (notes || "")
    .replace(/\[PRINTER:[^\]]+\]\s*/gi, "")
    .replace(/\[Assigned Hardware:[^\]]+\]\s*/gi, "")
    .trim();
  if (!printer || String(printer).trim().toLowerCase() === 'unassigned') return cleanNotes;
  return `[PRINTER:${String(printer).trim()}] ${cleanNotes}`.trim();
}

function getDefaultCatalogMaterialName(catalog) {
  const entries = Object.entries(catalog || {}).filter(([, d]) => d && typeof d === 'object');
  const firstInStock = entries.find(([, d]) => d.in_stock !== false);
  if (firstInStock) return firstInStock[1].name || firstInStock[0];
  if (entries.length > 0) return entries[0][1].name || entries[0][0];
  return 'PLA';
}

function resolveMaterialSelectValue(rawMaterial, catalog) {
  const trimmed = String(rawMaterial || '').trim();
  if (!trimmed) return getDefaultCatalogMaterialName(catalog);
  const entries = Object.entries(catalog || {});
  const targetKey = makeFilamentKey(trimmed).toLowerCase();
  const exactOrCaseMatch = entries.find(([k, d]) => {
    const label = String(d?.name || k).trim();
    return label.toLowerCase() === trimmed.toLowerCase() || k.toLowerCase() === targetKey;
  });
  if (exactOrCaseMatch) {
    return exactOrCaseMatch[1]?.name || exactOrCaseMatch[0];
  }
  // Preserve exact casing for custom or deleted/archived filaments
  return trimmed;
}

function getDeliveryMode(orderOrNotes) {
  return getDeliveryModeFromOrder(orderOrNotes);
}

function getOrderDeposit(orderOrNotes) {
  if (!orderOrNotes) return 0;
  if (typeof orderOrNotes === 'object') {
    if (orderOrNotes.deposit_required !== undefined && orderOrNotes.deposit_required !== null && !isNaN(Number(orderOrNotes.deposit_required))) {
      return Number(orderOrNotes.deposit_required);
    }
    const notes = orderOrNotes.notes || '';
    const match = notes.match(/\[DEPOSIT:([^\]]+)\]/i) || notes.match(/(?:\[Deposit:|\|\s*Deposit:)\s*([^\]|EGP\s]+)/i);
    if (match) {
      const parsed = parseFloat(match[1]);
      if (!isNaN(parsed)) return parsed;
    }
    return Math.round((Number(orderOrNotes.totalprice) || 0) * 0.5);
  }
  const match = String(orderOrNotes).match(/\[DEPOSIT:([^\]]+)\]/i) || String(orderOrNotes).match(/(?:\[Deposit:|\|\s*Deposit:)\s*([^\]|EGP\s]+)/i);
  return match ? (parseFloat(match[1]) || 0) : 0;
}

function getOrderPrintHours(orderOrNotes) {
  if (!orderOrNotes) return 0.5;
  if (typeof orderOrNotes === 'object') {
    if (orderOrNotes.printhours !== undefined && orderOrNotes.printhours !== null && !isNaN(Number(orderOrNotes.printhours))) {
      return Number(orderOrNotes.printhours);
    }
    const notes = orderOrNotes.notes || '';
    const match = notes.match(/\[HOURS:([^\]]+)\]/i) || notes.match(/\[Time:\s*([^\]|h]+)/i);
    if (match) {
      const parsed = parseFloat(match[1]);
      if (!isNaN(parsed)) return parsed;
    }
    const w = Number(orderOrNotes.weightgrams) || 0;
    return w > 0 ? Number((w / 35).toFixed(1)) : 0.5;
  }
  const match = String(orderOrNotes).match(/\[HOURS:([^\]]+)\]/i) || String(orderOrNotes).match(/\[Time:\s*([^\]|h]+)/i);
  return match ? (parseFloat(match[1]) || 0.5) : 0.5;
}

function getOrderPaymentInfo(order) {
  if (!order) return { status: 'unpaid', paidAmount: 0 };

  // 1. Direct database column support
  if (order.payment_status) {
    const s = String(order.payment_status).toLowerCase().trim();
    if (['paid', 'partial', 'unpaid'].includes(s)) {
      const orderTotal = Number(order.totalprice || 0);
      const paid = order.paid_amount !== undefined && order.paid_amount !== null && !isNaN(order.paid_amount)
        ? Number(order.paid_amount)
        : (s === 'paid' ? orderTotal : (s === 'partial' ? getOrderDeposit(order) : 0));
      return { status: s, paidAmount: paid };
    }
  }

  // 2. Embedded tag in notes: [PAYMENT:paid:150] or [PAYMENT:partial] or [PAYMENT:unpaid]
  const notes = order.notes || '';
  const match = notes.match(/\[PAYMENT:([^:\]]+)(?::([^\]]+))?\]/i);
  if (match) {
    const s = match[1].toLowerCase().trim();
    const cleanStatus = ['paid', 'partial', 'unpaid'].includes(s) ? s : 'unpaid';
    const amt = match[2] ? parseFloat(match[2]) : (cleanStatus === 'paid' ? Number(order.totalprice || 0) : (cleanStatus === 'partial' ? getOrderDeposit(order) : 0));
    return { status: cleanStatus, paidAmount: isNaN(amt) ? 0 : amt };
  }

  // 3. Fallback to deposit_paid column
  const depositPaid = Number(order.deposit_paid || 0);
  const total = Number(order.totalprice || 0);
  if (depositPaid >= total && total > 0) return { status: 'paid', paidAmount: depositPaid };
  if (depositPaid > 0) return { status: 'partial', paidAmount: depositPaid };

  return { status: 'unpaid', paidAmount: 0 };
}

let depositColsSupported = true;
let paymentStatusColsSupported = false;
let deliveryModeColSupported = true;
let completedAtColSupported = true;

function isMissingOrderColumnError(err) {
  return Boolean(
    err &&
    (err.code === '42703' ||
      err.code === 'PGRST204' ||
      /column|schema cache/i.test(err.message || ''))
  );
}

function isPersistedOrderId(id) {
  if (id === null || id === undefined) return false;
  const s = String(id).trim();
  return s !== '' && s !== 'undefined' && s !== 'null' && !s.startsWith('ETB-');
}

function setOrderPaymentInNotes(notes, status, paidAmount = 0) {
  const clean = (notes || '').replace(/\[PAYMENT:[^\]]+\]/gi, '').trim();
  const amt = parseFloat(paidAmount) || 0;
  const tag = `[PAYMENT:${status}:${amt}]`;
  return clean ? `${clean} ${tag}` : tag;
}

function setDepositAndBalanceInNotes(notes, totalPrice) {
  const cleanPrice = Math.max(0, Math.round((Number(totalPrice) || 0) * 100) / 100);
  const deposit = Math.ceil(cleanPrice * 0.5);
  const remaining = Math.max(0, Math.round((cleanPrice - deposit) * 100) / 100);
  const cleanNotes = (notes || '')
    .replace(/\[DEPOSIT:[^\]]+\]/gi, '')
    .replace(/\[BALANCE:[^\]]+\]/gi, '')
    .trim();
  return {
    totalPrice: cleanPrice,
    deposit,
    remaining,
    notes: `${cleanNotes} [DEPOSIT:${deposit}] [BALANCE:${remaining}]`.trim()
  };
}

// ─────────────────────────────────────────────────────────────
// Quality & Service Tier Helper Functions
// ─────────────────────────────────────────────────────────────
export function getOrderQuality(orderOrNotes) {
  if (!orderOrNotes) return { tier: 'standard', layerHeight: 0.20, infill: 20, supports: true, label: 'Standard (0.20mm)' };
  const notes = typeof orderOrNotes === 'object'
    ? (orderOrNotes.notes || '')
    : String(orderOrNotes);

  const tierMatch = notes.match(/\[(?:QUALITY|PROFILE|TIER):([^\]]+)\]/i);
  let tier = tierMatch ? tierMatch[1].trim().toLowerCase() : null;

  const layerMatch = notes.match(/\[LAYER:([^\]]+)\]/i);
  let layerHeight = layerMatch ? parseFloat(layerMatch[1].replace(/mm/i, '')) : null;

  const infillMatch = notes.match(/\[INFILL:([^\]]+)\]/i);
  let infill = infillMatch ? parseInt(infillMatch[1].replace(/%/i, ''), 10) : null;

  const supportsMatch = notes.match(/\[SUPPORTS:([^\]]+)\]/i);
  let supports = supportsMatch ? (supportsMatch[1].trim().toLowerCase() !== 'no') : true;

  if (!tier && (layerHeight || infill !== null)) {
    tier = 'custom';
  } else if (!tier) {
    tier = 'standard';
  }

  if (!layerHeight || isNaN(layerHeight)) {
    if (tier === 'economy') layerHeight = 0.28;
    else if (tier === 'professional') layerHeight = 0.12;
    else layerHeight = 0.20;
  }

  if (infill === null || isNaN(infill)) {
    if (tier === 'economy') infill = 15;
    else if (tier === 'professional') infill = 25;
    else infill = 20;
  }

  let label = 'Standard (0.20mm)';
  if (tier === 'economy') label = 'Economy (Draft 0.28mm)';
  else if (tier === 'professional') label = 'Professional (Fine 0.12mm)';
  else if (tier === 'custom') label = `Custom (${layerHeight.toFixed(2)}mm, ${infill}%)`;
  else label = 'Standard (0.20mm)';

  return { tier, layerHeight, infill, supports, label };
}

export function setOrderQualityInNotes(notes, qualityData) {
  let clean = (notes || '')
    .replace(/\[PROFILE:[^\]]+\]/gi, '')
    .replace(/\[TIER:[^\]]+\]/gi, '')
    .replace(/\[QUALITY:[^\]]+\]/gi, '')
    .replace(/\[LAYER:[^\]]+\]/gi, '')
    .replace(/\[INFILL:[^\]]+\]/gi, '')
    .replace(/\[SUPPORTS:[^\]]+\]/gi, '')
    .trim();

  const tier = (qualityData.tier || 'standard').toLowerCase();
  const layerHeight = Number(qualityData.layerHeight || (tier === 'economy' ? 0.28 : tier === 'professional' ? 0.12 : 0.20)).toFixed(2);
  const infill = qualityData.infill !== undefined && qualityData.infill !== null ? qualityData.infill : (tier === 'economy' ? 15 : tier === 'professional' ? 25 : 20);
  const supports = qualityData.supports !== false ? 'yes' : 'no';

  const tags = `[PROFILE:${tier}] [TIER:${tier}] [QUALITY:${tier}] [LAYER:${layerHeight}mm] [INFILL:${infill}%] [SUPPORTS:${supports}]`;
  return clean ? `${clean} ${tags}` : tags;
}

export default function AdminDashboard({
  orders = [],
  setOrders = () => {},
  config = {},
  setConfig = () => {},
  supabase,
  PRINTERS = ["CC Abdalla", "CC Mazen"],
  fetchOrders = () => {},
  fetchConfig = () => {},
  handleAdminLogout = () => {},
  addToast = () => {},
  exportCSV = () => {},
  galleryItems = [],
  newGalleryItem = { title: "", description: "" },
  setNewGalleryItem = () => {},
  newGalleryFiles = [],
  setNewGalleryFiles = () => {},
  galleryUploading = false,
  galleryProcessing = false,
  setGalleryProcessing = () => {},
  handleAddGalleryItem = () => {},
  handleDeleteGalleryItem = () => {},
  handleTestTelegram = () => {},
  isTestingTelegram = false,
  handleTestDiscord = () => {},
  isTestingDiscord = false,
  handleTestEmail = () => {},
  isTestingEmail = false,
  triggerOrderEmail = null,
  materials: propMaterials,
  setMaterials: propSetMaterials,
  configLoaded = true,
  storeConfig = null,
  onSaveStoreConfig = null,
  adminEmail = ''
}) {
  const [resolvedAdminEmail, setResolvedAdminEmail] = useState(() => String(adminEmail || '').trim());

  useEffect(() => {
    if (adminEmail && String(adminEmail).trim()) {
      setResolvedAdminEmail(String(adminEmail).trim());
      return;
    }
    let active = true;
    if (supabase?.auth?.getUser) {
      supabase.auth.getUser().then(({ data }) => {
        if (active && data?.user?.email) {
          setResolvedAdminEmail(String(data.user.email).trim());
        }
      }).catch(() => {});
    }
    return () => { active = false; };
  }, [adminEmail, supabase]);

  const signedInPartner = useMemo(() => resolveSignedInPartner(resolvedAdminEmail), [resolvedAdminEmail]);

  // Mobile Viewport Detection for clean responsive layouts on phones
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 768 : false));

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Theme state: Apple Business Light vs Apple Pro Dark
  const [isAppleDark, setIsAppleDark] = useState(() => {
    try {
      return localStorage.getItem('apple_admin_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const toggleAppleTheme = () => {
    setIsAppleDark(prev => {
      const next = !prev;
      localStorage.setItem('apple_admin_theme', next ? 'dark' : 'light');
      return next;
    });
  };

  // Apple Color Tokens
  const theme = useMemo(() => {
    if (isAppleDark) {
      return {
        bg: '#000000',
        canvas: '#161617',
        surface: '#1c1c1e',
        surfaceHover: '#2c2c2e',
        border: 'rgba(255, 255, 255, 0.1)',
        borderSubtle: 'rgba(255, 255, 255, 0.05)',
        text: '#f5f5f7',
        textSecondary: '#86868b',
        textMuted: '#636366',
        accent: '#2997ff',
        buttonPrimaryBg: '#ffffff',
        buttonPrimaryText: '#000000',
        buttonSecondaryBg: 'rgba(255, 255, 255, 0.08)',
        buttonSecondaryText: '#f5f5f7',
        statusGreen: '#30d158',
        statusOrange: '#ff9f0a',
        statusRed: '#ff453a',
        inspectorBg: '#1c1c1e'
      };
    }
    // Apple Business Light (Default matching screenshots)
    return {
      bg: '#f5f5f7',
      canvas: '#ffffff',
      surface: '#ffffff',
      surfaceHover: '#f5f5f7',
      border: 'rgba(0, 0, 0, 0.08)',
      borderSubtle: 'rgba(0, 0, 0, 0.04)',
      text: '#1d1d1f',
      textSecondary: '#86868b',
      textMuted: '#a1a1a6',
      accent: '#0071e3',
      buttonPrimaryBg: '#000000',
      buttonPrimaryText: '#ffffff',
      buttonSecondaryBg: 'rgba(0, 0, 0, 0.05)',
      buttonSecondaryText: '#1d1d1f',
      statusGreen: '#34c759',
      statusOrange: '#ff9500',
      statusRed: '#ff3b30',
      inspectorBg: '#ffffff'
    };
  }, [isAppleDark]);

  // Navigation: 'orders' | 'fleet' | 'partners' | 'settings' | 'gallery'
  const [activeNav, setActiveNav] = useState('orders');

  // Direct Wi-Fi live printer telemetry + Supabase cloud sync (on-demand + 20-minute polling)
  const printerMonitor = usePrinterLiveMonitor(PRINTERS, { supabase, addToast });

  const handleCopyTelemetrySql = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(DEVICE_TELEMETRY_SETUP_SQL);
        addToast('Supabase setup SQL copied to clipboard', 'success');
        return;
      }
      addToast('Clipboard unavailable — run supabase/migrations/20261128000000_device_telemetry.sql in SQL Editor.', 'info');
    } catch {
      addToast('Failed to copy SQL — run supabase/migrations/20261128000000_device_telemetry.sql in SQL Editor.', 'error');
    }
  };

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'queued' | 'printing' | 'done' | 'cancelled'
  const [printerFilter, setPrinterFilter] = useState('all'); // 'all' | 'CC Abdalla' | 'CC Mazen'

  // Selected Order for Apple Inspector Slide-out Sheet
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [inspectorTab, setInspectorTab] = useState('overview'); // 'overview' | 'specs' | 'payment'
  const [editingOrderTotalId, setEditingOrderTotalId] = useState(null);
  const [editingTimestampField, setEditingTimestampField] = useState(null); // 'created' | 'completed' | null
  const [timestampDraft, setTimestampDraft] = useState('');
  const [savingTimestamp, setSavingTimestamp] = useState(false);

  // Pricing Parameters State
  const [pricingSettings, setPricingSettings] = useState(() => {
    try {
      const cached = localStorage.getItem('etba3ly_pricing_settings');
      const goalCached = localStorage.getItem('etba3ly_weekly_grams_goal');
      if (cached) {
        const parsed = JSON.parse(cached);
        const microFlat = Number(parsed.micro_order_flat_price ?? DEFAULT_PRICING_SETTINGS.micro_order_flat_price) || 50;
        return {
          ...DEFAULT_PRICING_SETTINGS,
          ...parsed,
          pickup_minimum: microFlat,
          weekly_grams_goal: goalCached ? Number(goalCached) : (Number(parsed.weekly_grams_goal) || 500),
          setup_fee: 0,
          printing_hourly_rate: 0,
          electricity_hourly_rate: 0,
          maintenance_hourly_rate: 0,
          depreciation_hourly_rate: 0,
          failed_print_reserve_pct: 0
        };
      } else if (goalCached) {
        return {
          ...DEFAULT_PRICING_SETTINGS,
          weekly_grams_goal: Number(goalCached) || 500
        };
      }
    } catch {}
    return { ...DEFAULT_PRICING_SETTINGS };
  });

  // Weekly Production Goal State (customizable grams per week in the tab)
  const [weeklyGoalInput, setWeeklyGoalInput] = useState(() => {
    try {
      const goalCached = localStorage.getItem('etba3ly_weekly_grams_goal');
      if (goalCached) return Number(goalCached) || 500;
    } catch {}
    return 500;
  });

  useEffect(() => {
    if (pricingSettings?.weekly_grams_goal) {
      setWeeklyGoalInput(pricingSettings.weekly_grams_goal);
    }
  }, [pricingSettings?.weekly_grams_goal]);

  const handleUpdateWeeklyGoal = async (newGoal) => {
    const val = Math.max(10, Math.round(Number(newGoal) || 500));
    setWeeklyGoalInput(val);
    const updated = { ...pricingSettings, weekly_grams_goal: val };
    setPricingSettings(updated);
    try {
      localStorage.setItem('etba3ly_weekly_grams_goal', String(val));
      localStorage.setItem('etba3ly_pricing_settings', JSON.stringify(updated));
      if (supabase) {
        const res = await saveSiteConfigPatch(supabase, config, {}, { pricingConfig: updated });
        if (res.config) {
          setConfig(res.config);
        }
        const hasSiteConfigPricingCol = Boolean(config && Object.prototype.hasOwnProperty.call(config, 'pricing_config'));
        if (!hasSiteConfigPricingCol && isOptionalTableAvailable('pricing_settings')) {
          const { error: psError, status: psStatus } = await supabase.from('pricing_settings').upsert({
            id: 'default',
            ...updated,
            updated_at: new Date().toISOString()
          });
          markOptionalTableResult('pricing_settings', { error: psError, status: psStatus });
        }
      }
      addToast(`Weekly production goal updated to ${val} g`, 'success');
    } catch (err) {
      console.warn('Error saving weekly goal to cloud:', err);
      addToast(`Weekly production goal set to ${val} g (cached locally)`, 'info');
    }
  };

  const [draftMaterials, setDraftMaterials] = useState(() => {
    if (propMaterials && typeof propMaterials === 'object' && Object.keys(propMaterials).length > 0) {
      return propMaterials;
    }
    try {
      const cached = localStorage.getItem('etba3ly_material_rates');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
          return parsed;
        }
      }
    } catch {}
    return { ...DEFAULT_MATERIAL_RATES };
  });

  const materials = draftMaterials;
  const materialsRef = useRef(draftMaterials);
  materialsRef.current = draftMaterials;

  const setMaterials = (next) => {
    setDraftMaterials(prev => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      materialsRef.current = resolved;
      return resolved;
    });
  };

  const materialsDirtyRef = useRef(false);
  const savedMaterialsRef = useRef(draftMaterials);
  const saveSeqRef = useRef(0);
  const completedSaveSeqRef = useRef(0);
  const [isPricingDirty, setIsPricingDirty] = useState(false);
  const markPricingDirty = () => {
    materialsDirtyRef.current = true;
    setIsPricingDirty(true);
  };

  useEffect(() => {
    if (
      propMaterials &&
      typeof propMaterials === 'object' &&
      Object.keys(propMaterials).length > 0 &&
      !materialsDirtyRef.current &&
      saveSeqRef.current === completedSaveSeqRef.current
    ) {
      setDraftMaterials(propMaterials);
      materialsRef.current = propMaterials;
      savedMaterialsRef.current = propMaterials;
    }
  }, [propMaterials]);

  const [isAddFilamentOpen, setIsAddFilamentOpen] = useState(false);
  const [newFilament, setNewFilament] = useState({ name: '', selling_rate: 3.5, cost: 0.66 });

  const [colorsList, setColorsList] = useState(() => (config?.colors || 'White, Black, Silver, Red, Orange, Marble White, Sky Blue, Green').split(',').map(c => c.trim()).filter(Boolean));
  const [newColorInput, setNewColorInput] = useState('');
  const [isAddColorOpen, setIsAddColorOpen] = useState(false);

  useEffect(() => {
    if (config && config.colors && !materialsDirtyRef.current) {
      setColorsList(config.colors.split(',').map(c => c.trim()).filter(Boolean));
    }
  }, [config?.colors]);

  const [savingSettings, setSavingSettings] = useState(false);

  // Website Content CMS State
  const [cmsData, setCmsData] = useState({
    hero_title: config?.hero_title || "Your Idea.\nMade Real.",
    hero_subtitle: config?.hero_subtitle || "Upload your 3D design, pick your material, and we'll print it for you - fast, affordable, and right here on campus.",
    why_title: config?.why_title || "Why Print With Us?",
    why_text: stripSiteConfigMeta(config?.why_text) || "We're students who love making things. Our setup is tuned for speed and precision, so you get your parts fast without breaking the bank. PLA, PETG, ABS, Carbon Fiber, TPU -- we've got what you need.",
    price_per_gram: config?.price_per_gram || 3.5,
    whatsapp_number: config?.whatsapp_number || ""
  });
  const [savingCMS, setSavingCMS] = useState(false);

  useEffect(() => {
    if (config) {
      setCmsData({
        hero_title: config.hero_title || "Your Idea.\nMade Real.",
        hero_subtitle: config.hero_subtitle || "Upload your 3D design, pick your material, and we'll print it for you - fast, affordable, and right here on campus.",
        why_title: config.why_title || "Why Print With Us?",
        why_text: stripSiteConfigMeta(config.why_text),
        price_per_gram: config.price_per_gram || 3.5,
        whatsapp_number: config.whatsapp_number || ""
      });
    }
  }, [config?.hero_title, config?.hero_subtitle, config?.why_title, config?.why_text, config?.price_per_gram, config?.whatsapp_number]);

  async function handleSaveCMS(e) {
    if (e) e.preventDefault();
    setSavingCMS(true);
    try {
      const cleanWhyText = stripSiteConfigMeta(cmsData.why_text);
      const parsedCmsRate = parseFloat(cmsData.price_per_gram);
      const newRate = Number.isFinite(parsedCmsRate) && parsedCmsRate > 0 ? parsedCmsRate : 3.5;

      const updatePayload = {
        hero_title: cmsData.hero_title,
        hero_subtitle: cmsData.hero_subtitle,
        why_title: cmsData.why_title,
        why_text: cleanWhyText,
        price_per_gram: newRate,
        whatsapp_number: (cmsData.whatsapp_number || "").trim(),
        ...(config?.brand_name === 'JUST print' || config?.brand_name === 'PrintQueue'
          ? { brand_name: 'Etba3ly' }
          : {})
      };

      const res = await saveSiteConfigPatch(supabase, config, updatePayload);
      if (!res.ok) {
        addToast(res.error || 'Failed to save website content', 'error');
        return;
      }

      setConfig(res.config);
      addToast('Website content updated live!', 'success');
    } catch (err) {
      console.error(err);
      addToast('Failed to save website content: ' + (err.message || err), 'error');
    } finally {
      setSavingCMS(false);
    }
  }

  // Edit Order Details Modal
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingOrderData, setEditingOrderData] = useState(null);
  const [editModalErrors, setEditModalErrors] = useState({ weightgrams: '', printhours: '', totalprice: '' });
  const [downloadingAllFiles, setDownloadingAllFiles] = useState(false);

  // Quick Add Order Modal
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [creatingQuickOrder, setCreatingQuickOrder] = useState(false);
  const [quickOrderErrors, setQuickOrderErrors] = useState({ weightGrams: '', printHours: '', customPrice: '' });
  useEffect(() => {
    if (!isQuickAddOpen) {
      setQuickOrderErrors({ weightGrams: '', printHours: '', customPrice: '' });
      return;
    }
    setQuickOrder(prev => {
      const hasMatch = Object.entries(materials || {}).some(
        ([k, d]) => (d?.name || k) === prev.material
      );
      if (hasMatch) return prev;
      return { ...prev, material: getDefaultCatalogMaterialName(materials) };
    });
  }, [isQuickAddOpen, materials]);
  const [quickOrder, setQuickOrder] = useState({
    name: '',
    phone: '',
    orderName: '',
    weightGrams: 30,
    printHours: 1.5,
    material: 'PLA',
    printer: 'CC Abdalla',
    tier: 'standard',
    customPrice: '',
    deliveryMode: 'pickup',
    notes: ''
  });

  // Apple Email Template Preview Modal
  const [showEmailPreviewModal, setShowEmailPreviewModal] = useState(false);
  const [emailPreviewStatus, setEmailPreviewStatus] = useState('queued');
  const [emailPreviewDeliveryMode, setEmailPreviewDeliveryMode] = useState('shipping');

  // Sync Remote Settings from site_config (single source of truth)
  useEffect(() => {
    let isMounted = true;
    const isEditingOrSaving = () =>
      materialsDirtyRef.current || saveSeqRef.current !== completedSaveSeqRef.current;

    async function loadRemote() {
      try {
        const { pricingConfig } = extractSiteConfigMeta(config);
        const hasSiteConfigPricingCol = Boolean(config && Object.prototype.hasOwnProperty.call(config, 'pricing_config'));
        if (isMounted && pricingConfig && typeof pricingConfig === 'object' && !isEditingOrSaving()) {
          const microFlat = Number(pricingConfig.micro_order_flat_price ?? DEFAULT_PRICING_SETTINGS.micro_order_flat_price) || 50;
          const cleanedPricing = { ...DEFAULT_PRICING_SETTINGS, ...pricingConfig, pickup_minimum: microFlat };
          setPricingSettings(prev => ({ ...prev, ...pricingConfig, pickup_minimum: microFlat }));
          try {
            localStorage.setItem('etba3ly_pricing_settings', JSON.stringify(cleanedPricing));
          } catch {}
        } else if (
          configLoaded &&
          !hasSiteConfigPricingCol &&
          supabase &&
          !isEditingOrSaving() &&
          isOptionalTableAvailable('pricing_settings')
        ) {
          try {
            const { data: sData, error: sError, status: sStatus } = await supabase.from('pricing_settings').select('*').limit(1).maybeSingle();
            markOptionalTableResult('pricing_settings', { error: sError, status: sStatus });
            if (isMounted && sData) {
              const microFlat = Number(sData.micro_order_flat_price ?? DEFAULT_PRICING_SETTINGS.micro_order_flat_price) || 50;
              const cleanedLegacy = { ...sData, pickup_minimum: microFlat };
              setPricingSettings(prev => ({ ...prev, ...cleanedLegacy }));
              localStorage.setItem('etba3ly_pricing_settings', JSON.stringify(cleanedLegacy));
            }
          } catch {
            // Optional legacy pricing_settings table may not exist
          }
        }

        if (config && (config.materials || config.why_text) && !isEditingOrSaving()) {
          const effectiveStudentRate = parseFloat(config?.price_per_gram) || 3.5;
          const mapped = parseFilamentCatalog(config.materials, config.why_text, effectiveStudentRate);
          if (isMounted && mapped && Object.keys(mapped).length > 0) {
            setMaterials(mapped);
            savedMaterialsRef.current = mapped;
            try {
              localStorage.setItem('etba3ly_material_rates', JSON.stringify(mapped));
            } catch {}
          }
        }
      } catch (e) {
        console.warn('Could not sync remote pricing settings:', e);
      }
    }
    loadRemote();
    return () => { isMounted = false; };
  }, [supabase, configLoaded, config?.materials, config?.why_text, config?.pricing_config, config?.price_per_gram]);

  // Keep selected order synced when orders list updates & auto-detect optional columns independently
  useEffect(() => {
    const persistedRows = orders.filter(o => isPersistedOrderId(o.id));
    if (persistedRows.length > 0) {
      depositColsSupported = persistedRows.some(o => Object.prototype.hasOwnProperty.call(o, 'deposit_required'));
      completedAtColSupported = persistedRows.some(o => Object.prototype.hasOwnProperty.call(o, 'completed_at'));
    }
    if (selectedOrder) {
      const fresh =
        orders.find(o => o.id === selectedOrder.id) ||
        (selectedOrder.tracking_code
          ? orders.find(o => o.tracking_code === selectedOrder.tracking_code && isPersistedOrderId(o.id))
          : null);
      if (fresh) setSelectedOrder(fresh);
    }
  }, [orders]);

  useEffect(() => {
    setEditingTimestampField(null);
    setTimestampDraft('');
  }, [selectedOrder?.id]);

  // ─────────────────────────────────────────────────────────────
  // Order Actions & Database Sync
  // ─────────────────────────────────────────────────────────────
  const handleUpdateStatus = async (orderId, newStatus) => {
    const normStatus = String(newStatus || 'queued').toLowerCase().trim();
    let targetId = orderId;
    if (!isPersistedOrderId(targetId) && selectedOrder?.tracking_code) {
      const matched = orders.find(o => o.tracking_code === selectedOrder.tracking_code && isPersistedOrderId(o.id));
      if (matched) targetId = matched.id;
    }
    if (!isPersistedOrderId(targetId)) {
      addToast('Saving order, please wait a moment', 'info');
      return;
    }
    const prevOrder = orders.find(o => o.id === targetId) || null;
    const wasDone = isOrderDoneStatus(prevOrder?.status);
    const nextIsDone = isOrderDoneStatus(normStatus);
    const existingCompletedDate = prevOrder ? getOrderCompletedDate(prevOrder) : null;
    const nextCompletedIso = nextIsDone
      ? (wasDone && existingCompletedDate ? existingCompletedDate.toISOString() : new Date().toISOString())
      : null;
    const cleanedNotesForReopen = !nextIsDone && prevOrder?.notes
      ? setCompletedIsoInNotes(prevOrder.notes, null)
      : prevOrder?.notes;

    const optimisticPatch = {
      status: normStatus,
      completed_at: nextCompletedIso,
      ...(cleanedNotesForReopen !== undefined && cleanedNotesForReopen !== prevOrder?.notes
        ? { notes: cleanedNotesForReopen }
        : {})
    };

    setOrders(prev => prev.map(o => o.id === targetId ? { ...o, ...optimisticPatch } : o));
    setSelectedOrder(prev => (prev && (prev.id === targetId || (prevOrder?.tracking_code && prev.tracking_code === prevOrder.tracking_code)) ? { ...prev, id: targetId, ...optimisticPatch } : prev));
    try {
      if (supabase) {
        let updateErr = null;
        if (completedAtColSupported) {
          const payload = {
            status: normStatus,
            completed_at: nextCompletedIso,
            ...(cleanedNotesForReopen !== undefined && cleanedNotesForReopen !== prevOrder?.notes
              ? { notes: cleanedNotesForReopen }
              : {})
          };
          ({ error: updateErr } = await supabase.from('orders').update(payload).eq('id', targetId));
          if (isMissingOrderColumnError(updateErr) && /completed_at/i.test(updateErr.message || '')) {
            completedAtColSupported = false;
            const fallbackNotes = setCompletedIsoInNotes(prevOrder?.notes || '', nextCompletedIso);
            ({ error: updateErr } = await supabase
              .from('orders')
              .update({ status: normStatus, notes: fallbackNotes })
              .eq('id', targetId));
            if (!updateErr) {
              setOrders(prev => prev.map(o => o.id === targetId ? { ...o, notes: fallbackNotes } : o));
              setSelectedOrder(prev => (prev && prev.id === targetId ? { ...prev, notes: fallbackNotes } : prev));
            }
          }
        } else {
          const fallbackNotes = setCompletedIsoInNotes(prevOrder?.notes || '', nextCompletedIso);
          ({ error: updateErr } = await supabase
            .from('orders')
            .update({ status: normStatus, notes: fallbackNotes })
            .eq('id', targetId));
          if (!updateErr) {
            setOrders(prev => prev.map(o => o.id === targetId ? { ...o, notes: fallbackNotes } : o));
            setSelectedOrder(prev => (prev && prev.id === targetId ? { ...prev, notes: fallbackNotes } : prev));
          }
        }
        if (updateErr) throw updateErr;
      }
      if (triggerOrderEmail && prevOrder && prevOrder.status !== normStatus) {
        const emailResult = await triggerOrderEmail('UPDATE', { ...prevOrder, ...optimisticPatch }, prevOrder);
        if (emailResult?.success && prevOrder.email) {
          addToast(`Status updated: ${normStatus} (email notification sent)`, 'info');
          return;
        }
      }
      addToast(`Status updated: ${normStatus}`, 'info');
    } catch (err) {
      console.error('Status update failed:', err);
      addToast('Status update failed', 'error');
      fetchOrders();
    }
  };

  const handleBeginEditTimestamp = (order, field) => {
    if (!order) return;
    const baseDate = field === 'created'
      ? (getOrderCreatedDate(order) || new Date())
      : (getOrderCompletedDate(order) || getOrderCreatedDate(order) || new Date());
    setEditingTimestampField(field);
    setTimestampDraft(toLocalDateTimeInputValue(baseDate));
  };

  const handleSaveOrderTimestamp = async (order, field, explicitIso = undefined) => {
    if (!order || !isPersistedOrderId(order.id)) {
      addToast('Saving order, please wait a moment', 'info');
      return;
    }

    let nextIso = null;
    let nextDateObj = null;
    if (explicitIso === null) {
      if (field === 'created') {
        addToast('Created timestamp cannot be empty', 'error');
        return;
      }
      nextIso = null;
    } else if (typeof explicitIso === 'string') {
      nextIso = explicitIso;
      nextDateObj = new Date(explicitIso);
    } else {
      const parsed = fromLocalDateTimeInputValue(timestampDraft);
      if (!parsed.ok) {
        addToast(parsed.error, 'error');
        return;
      }
      nextIso = parsed.iso;
      nextDateObj = parsed.date;
    }

    if (nextDateObj && !Number.isNaN(nextDateObj.getTime())) {
      if (field === 'created') {
        const existingCompleted = getOrderCompletedDate(order);
        if (existingCompleted && nextDateObj.getTime() > existingCompleted.getTime()) {
          addToast('Order Created cannot be later than Order Completed', 'error');
          return;
        }
      } else if (field === 'completed') {
        const existingCreated = getOrderCreatedDate(order);
        if (existingCreated && nextDateObj.getTime() < existingCreated.getTime()) {
          addToast('Order Completed cannot be earlier than Order Created', 'error');
          return;
        }
      }
    }

    setSavingTimestamp(true);
    const prevOrdersSnapshot = orders;

    if (field === 'created') {
      setOrders(prev => prev.map(o => o.id === order.id ? { ...o, createdat: nextIso } : o));
      setSelectedOrder(prev => (prev && prev.id === order.id ? { ...prev, createdat: nextIso } : prev));
      try {
        if (supabase) {
          const { error } = await supabase
            .from('orders')
            .update({ createdat: nextIso })
            .eq('id', order.id);
          if (error) throw error;
        }
        setEditingTimestampField(null);
        addToast('Created timestamp updated', 'success');
      } catch (err) {
        console.error('Failed to update created timestamp:', err);
        setOrders(prevOrdersSnapshot);
        addToast('Failed to update created timestamp', 'error');
        fetchOrders();
      } finally {
        setSavingTimestamp(false);
      }
      return;
    }

    // field === 'completed'
    const cleanedNotes = setCompletedIsoInNotes(order.notes || '', null);
    const optimistic = {
      completed_at: nextIso,
      ...(cleanedNotes !== (order.notes || '') ? { notes: cleanedNotes } : {})
    };
    setOrders(prev => prev.map(o => o.id === order.id ? { ...o, ...optimistic } : o));
    setSelectedOrder(prev => (prev && prev.id === order.id ? { ...prev, ...optimistic } : prev));

    try {
      if (supabase) {
        let updateErr = null;
        if (completedAtColSupported) {
          ({ error: updateErr } = await supabase
            .from('orders')
            .update(optimistic)
            .eq('id', order.id));
          if (isMissingOrderColumnError(updateErr) && /completed_at/i.test(updateErr.message || '')) {
            completedAtColSupported = false;
            const fallbackNotes = setCompletedIsoInNotes(order.notes || '', nextIso);
            ({ error: updateErr } = await supabase
              .from('orders')
              .update({ notes: fallbackNotes })
              .eq('id', order.id));
            if (!updateErr) {
              setOrders(prev => prev.map(o => o.id === order.id ? { ...o, notes: fallbackNotes } : o));
              setSelectedOrder(prev => (prev && prev.id === order.id ? { ...prev, notes: fallbackNotes } : prev));
            }
          }
        } else {
          const fallbackNotes = setCompletedIsoInNotes(order.notes || '', nextIso);
          ({ error: updateErr } = await supabase
            .from('orders')
            .update({ notes: fallbackNotes })
            .eq('id', order.id));
          if (!updateErr) {
            setOrders(prev => prev.map(o => o.id === order.id ? { ...o, notes: fallbackNotes } : o));
            setSelectedOrder(prev => (prev && prev.id === order.id ? { ...prev, notes: fallbackNotes } : prev));
          }
        }
        if (updateErr) throw updateErr;
      }
      setEditingTimestampField(null);
      addToast(nextIso ? 'Completed timestamp updated' : 'Completed timestamp cleared', 'success');
    } catch (err) {
      console.error('Failed to update completed timestamp:', err);
      setOrders(prevOrdersSnapshot);
      addToast('Failed to update completed timestamp', 'error');
      fetchOrders();
    } finally {
      setSavingTimestamp(false);
    }
  };

  const handleAssignPrinter = async (orderId, printerName) => {
    if (!isPersistedOrderId(orderId)) {
      addToast('Saving order, please wait a moment', 'info');
      return;
    }
    const targetOrder = orders.find(o => o.id === orderId);
    if (!targetOrder) return;
    const isUnassigned = !printerName || String(printerName).trim().toLowerCase() === 'unassigned';
    const updatedNotes = setPrinterInNotes(targetOrder.notes, isUnassigned ? null : printerName);

    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, notes: updatedNotes, printer: isUnassigned ? null : printerName } : o));
    setSelectedOrder(prev => (prev && prev.id === orderId ? { ...prev, notes: updatedNotes, printer: isUnassigned ? null : printerName } : prev));
    try {
      if (supabase) {
        const { error } = await supabase.from('orders').update({ notes: updatedNotes }).eq('id', orderId);
        if (error) throw error;
      }
      addToast(isUnassigned ? 'Printer unassigned' : `Assigned to ${printerName}`, 'success');
    } catch (err) {
      console.error('Printer assignment failed:', err);
      fetchOrders();
    }
  };

  const handleUpdateDeliveryMode = async (orderId, nextMode) => {
    if (!isPersistedOrderId(orderId)) {
      addToast('Saving order, please wait a moment', 'info');
      return;
    }
    const targetOrder = orders.find(o => o.id === orderId);
    if (!targetOrder) return;
    const normalizedMode = normalizeDeliveryMode(nextMode);
    const updatedNotes = setDeliveryModeInNotes(targetOrder.notes, normalizedMode);

    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, delivery_mode: normalizedMode, notes: updatedNotes } : o));
    setSelectedOrder(prev => (prev && prev.id === orderId ? { ...prev, delivery_mode: normalizedMode, notes: updatedNotes } : prev));
    try {
      if (supabase) {
        let updateErr = null;
        if (deliveryModeColSupported) {
          ({ error: updateErr } = await supabase
            .from('orders')
            .update({ delivery_mode: normalizedMode, notes: updatedNotes })
            .eq('id', orderId));
          if (isMissingOrderColumnError(updateErr) && /delivery_mode/i.test(updateErr.message || '')) {
            deliveryModeColSupported = false;
            ({ error: updateErr } = await supabase
              .from('orders')
              .update({ notes: updatedNotes })
              .eq('id', orderId));
          }
        } else {
          ({ error: updateErr } = await supabase
            .from('orders')
            .update({ notes: updatedNotes })
            .eq('id', orderId));
        }
        if (updateErr) throw updateErr;
      }
      addToast(`Fulfillment updated: ${formatDeliveryMode(normalizedMode)}`, 'success');
    } catch (err) {
      console.error('Fulfillment update failed:', err);
      addToast('Failed to update fulfillment mode', 'error');
      fetchOrders();
    }
  };

  const handleUpdateOrderPrice = async (order, nextPrice) => {
    if (!order) return;
    if (!isPersistedOrderId(order.id)) {
      addToast('Saving order, please wait a moment', 'info');
      return;
    }
    const { totalPrice: newPrice, deposit: newDeposit, remaining: newRemaining, notes: syncedNotes } = setDepositAndBalanceInNotes(order.notes, nextPrice);
    const payInfo = getOrderPaymentInfo(order);
    let updatedNotes = syncedNotes;
    let clampedPaidAmount = payInfo.paidAmount;
    if (payInfo.status === 'partial' && payInfo.paidAmount > newPrice) {
      clampedPaidAmount = newPrice;
      updatedNotes = setOrderPaymentInNotes(updatedNotes, 'partial', clampedPaidAmount);
    } else if (payInfo.status === 'paid' && payInfo.paidAmount > newPrice) {
      clampedPaidAmount = newPrice;
      updatedNotes = setOrderPaymentInNotes(updatedNotes, 'paid', clampedPaidAmount);
    }

    const priceUpdates = {
      totalprice: newPrice,
      notes: updatedNotes,
      deposit_required: newDeposit,
      remaining_balance: payInfo.status === 'unpaid' ? newPrice : Math.max(0, newPrice - clampedPaidAmount),
      ...(payInfo.paidAmount !== clampedPaidAmount ? { paid_amount: clampedPaidAmount, deposit_paid: clampedPaidAmount } : {}),
      price_locked: true
    };

    setOrders(prev => prev.map(o => o.id === order.id ? { ...o, ...priceUpdates } : o));
    setSelectedOrder(prev => (prev && prev.id === order.id ? { ...prev, ...priceUpdates } : prev));

    try {
      if (supabase) {
        const baseUpdate = { totalprice: newPrice, notes: updatedNotes };
        let error = null;
        if (depositColsSupported) {
          const fullUpdate = {
            ...baseUpdate,
            deposit_required: newDeposit,
            remaining_balance: priceUpdates.remaining_balance
          };
          ({ error } = await supabase.from('orders').update(fullUpdate).eq('id', order.id));
          if (isMissingOrderColumnError(error)) {
            depositColsSupported = false;
            ({ error } = await supabase.from('orders').update(baseUpdate).eq('id', order.id));
          }
        } else {
          ({ error } = await supabase.from('orders').update(baseUpdate).eq('id', order.id));
        }
        if (error) throw error;
      }
      addToast(`Price updated: ${newPrice.toFixed(2)} EGP`, 'success');
    } catch (err) {
      console.error('Failed to update order price:', err);
      addToast('Failed to save updated price', 'error');
      fetchOrders();
    }
  };

  const handleRecalculateOrderPrice = async (order) => {
    const w = Number(order.weightgrams) || 0;
    const h = getOrderPrintHours(order);
    const mode = getDeliveryMode(order);
    const quote = calculateOrderQuote({
      items: [{ weightGrams: w, printHours: h, materialKey: order.material || 'pla' }],
      deliveryMode: mode,
      customSettings: pricingSettings,
      customMaterials: materials
    });

    await handleUpdateOrderPrice(order, quote.customerTotal);
  };

  const handleDownloadAllOrderFiles = async (downloadableFiles) => {
    if (!Array.isArray(downloadableFiles) || downloadableFiles.length === 0 || downloadingAllFiles) return;
    setDownloadingAllFiles(true);
    try {
      for (let i = 0; i < downloadableFiles.length; i++) {
        const fileEntry = downloadableFiles[i];
        try {
          const response = await fetch(fileEntry.url);
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const blob = await response.blob();
          const blobUrl = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = fileEntry.rawFileName || `model_${i + 1}`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
        } catch {
          const fallbackLink = document.createElement('a');
          fallbackLink.href = fileEntry.downloadUrl || fileEntry.url;
          fallbackLink.rel = 'noreferrer';
          fallbackLink.download = fileEntry.rawFileName || `model_${i + 1}`;
          document.body.appendChild(fallbackLink);
          fallbackLink.click();
          document.body.removeChild(fallbackLink);
        }
        if (i < downloadableFiles.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 260));
        }
      }
      addToast(`Started download for ${downloadableFiles.length} files`, 'success');
    } finally {
      setDownloadingAllFiles(false);
    }
  };

  const handleOpenEditModal = (order) => {
    const q = getOrderQuality(order);
    setEditModalErrors({ weightgrams: '', printhours: '', totalprice: '' });
    setEditingOrderData({
      id: order.id,
      name: order.name || '',
      phone: order.phone || '',
      ordername: order.ordername || '',
      material: resolveMaterialSelectValue(order.material, materials),
      weightgrams: order.weightgrams || 0,
      printhours: getOrderPrintHours(order),
      totalprice: order.totalprice || 0,
      delivery_mode: getDeliveryMode(order),
      printer: getPrinterFromNotes(order.notes) || 'Unassigned',
      tier: q.tier,
      layerHeight: q.layerHeight,
      infill: q.infill,
      supports: q.supports,
      customerNotes: getCleanCustomerNotes(order)
    });
    setIsEditModalOpen(true);
  };

  const handleSaveOrderEdit = async (e) => {
    if (e) e.preventDefault();
    if (!editingOrderData) return;
    const firstEditError = editModalErrors.weightgrams || editModalErrors.printhours || editModalErrors.totalprice;
    if (firstEditError) {
      addToast(firstEditError, 'error');
      return;
    }

    const { id, name, phone, ordername, material, weightgrams, printhours, totalprice, delivery_mode, printer, tier, layerHeight, infill, supports, customerNotes } = editingOrderData;
    if (!isPersistedOrderId(id)) {
      addToast('Saving order, please wait a moment', 'info');
      return;
    }
    const priceEval = evaluateMathExpression(totalprice, { precision: 2 });
    const resolvedPrice = priceEval.ok ? priceEval.value : Math.max(0, Number(totalprice) || 0);

    const normalizedDelivery = normalizeDeliveryMode(delivery_mode);
    const currentOrder = orders.find(o => o.id === id);
    const resolvedPrinter = (!printer || String(printer).trim().toLowerCase() === 'unassigned') ? null : printer;
    let updatedNotes = setPrinterInNotes(currentOrder?.notes || '', resolvedPrinter);
    updatedNotes = setOrderQualityInNotes(updatedNotes, { tier, layerHeight, infill, supports });
    updatedNotes = updatedNotes
      .replace(/\[HOURS:[^\]]+\]/gi, '')
      .replace(/\[Time:[^\]]+\]/gi, '')
      .trim();
    updatedNotes = setDeliveryModeInNotes(updatedNotes, normalizedDelivery);
    const depositSync = setDepositAndBalanceInNotes(
      `${updatedNotes} [HOURS:${printhours || 1}]`.trim(),
      resolvedPrice
    );
    updatedNotes = setCustomerNotesInNotes(depositSync.notes, customerNotes);
    const payInfo = getOrderPaymentInfo(currentOrder);
    if ((payInfo.status === 'partial' || payInfo.status === 'paid') && payInfo.paidAmount > depositSync.totalPrice) {
      updatedNotes = setOrderPaymentInNotes(updatedNotes, payInfo.status, depositSync.totalPrice);
    }

    const basePayload = {
      name,
      phone,
      ordername,
      material,
      weightgrams: Number(weightgrams) || 0,
      totalprice: depositSync.totalPrice,
      notes: updatedNotes
    };
    const dbPayload = {
      ...basePayload,
      ...(depositColsSupported ? {
        deposit_required: depositSync.deposit,
        remaining_balance: depositSync.remaining
      } : {}),
      ...(deliveryModeColSupported ? {
        delivery_mode: normalizedDelivery
      } : {})
    };

    const updatedState = {
      ...(currentOrder || {}),
      ...basePayload,
      printer: resolvedPrinter,
      deposit_required: depositSync.deposit,
      remaining_balance: depositSync.remaining,
      printhours: Number(printhours) || 0,
      delivery_mode: normalizedDelivery
    };

    setOrders(prev => prev.map(o => o.id === id ? updatedState : o));
    setSelectedOrder(prev => (prev && prev.id === id ? updatedState : prev));
    setIsEditModalOpen(false);

    try {
      if (supabase) {
        let payloadToSend = { ...dbPayload };
        let updateErr = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          ({ error: updateErr } = await supabase.from('orders').update(payloadToSend).eq('id', id));
          if (!updateErr || !isMissingOrderColumnError(updateErr)) break;
          const msg = updateErr.message || '';
          let stripped = false;
          if (/delivery_mode/i.test(msg) && 'delivery_mode' in payloadToSend) {
            deliveryModeColSupported = false;
            delete payloadToSend.delivery_mode;
            stripped = true;
          }
          if (/deposit_required|remaining_balance/i.test(msg) && ('deposit_required' in payloadToSend || 'remaining_balance' in payloadToSend)) {
            depositColsSupported = false;
            delete payloadToSend.deposit_required;
            delete payloadToSend.remaining_balance;
            stripped = true;
          }
          if (!stripped) {
            payloadToSend = { ...basePayload };
            break;
          }
        }
        if (updateErr) throw updateErr;
      }
      addToast('Order details updated', 'success');
      fetchOrders();
    } catch (err) {
      console.error('Error updating order:', err);
      addToast('Failed to save order details: ' + (err.message || err), 'error');
      fetchOrders();
    }
  };

  const handleDeleteOrder = async (orderId) => {
    if (!isPersistedOrderId(orderId)) {
      addToast('Saving order, please wait a moment', 'info');
      return;
    }
    if (!window.confirm(`Permanently delete order #${String(orderId).slice(0, 8)}?`)) return;
    setOrders(prev => prev.filter(o => o.id !== orderId));
    if (selectedOrder?.id === orderId) setSelectedOrder(null);
    try {
      if (supabase) {
        await cleanupOrderAdminNotesForOrders(supabase, orderId);
        const { error } = await supabase.from('orders').delete().eq('id', orderId);
        if (error) throw error;
      }
      addToast('Order deleted', 'info');
    } catch (err) {
      console.error('Failed to delete order:', err);
      fetchOrders();
    }
  };

  const handleUpdatePaymentStatus = async (orderId, targetStatus) => {
    if (!isPersistedOrderId(orderId)) {
      addToast('Saving order, please wait a moment', 'info');
      return;
    }
    const targetOrder = orders.find(o => o.id === orderId) || selectedOrder;
    if (!targetOrder) return;

    const validStatus = ['paid', 'partial', 'unpaid'].includes(targetStatus) ? targetStatus : 'unpaid';
    const totalPrice = Number(targetOrder.totalprice || 0);
    const depositReq = getOrderDeposit(targetOrder) || Math.ceil(totalPrice * 0.5);

    let paidAmount = 0;
    if (validStatus === 'paid') {
      paidAmount = totalPrice;
    } else if (validStatus === 'partial') {
      paidAmount = Math.min(totalPrice, depositReq);
    } else {
      paidAmount = 0;
    }

    const remainingBalance = Math.max(0, totalPrice - paidAmount);
    const updatedNotes = setOrderPaymentInNotes(targetOrder.notes, validStatus, paidAmount);

    const updatedOrderFields = {
      ...(paymentStatusColsSupported ? { payment_status: validStatus, paid_amount: paidAmount } : {}),
      deposit_paid: paidAmount,
      remaining_balance: remainingBalance,
      notes: updatedNotes
    };

    // Immediate optimistic state update
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, ...updatedOrderFields } : o));
    setSelectedOrder(prev => (prev && prev.id === orderId ? { ...prev, ...updatedOrderFields } : prev));

    try {
      if (supabase) {
        if (paymentStatusColsSupported && depositColsSupported) {
          const { error: fullError } = await supabase.from('orders').update({
            payment_status: validStatus,
            paid_amount: paidAmount,
            deposit_paid: paidAmount,
            remaining_balance: remainingBalance,
            notes: updatedNotes
          }).eq('id', orderId);

          if (fullError) {
            if (isMissingOrderColumnError(fullError)) {
              paymentStatusColsSupported = false;
            }
            const { error: depositErr } = await supabase.from('orders').update({
              deposit_paid: paidAmount,
              remaining_balance: remainingBalance,
              notes: updatedNotes
            }).eq('id', orderId);
            if (depositErr) {
              if (isMissingOrderColumnError(depositErr)) depositColsSupported = false;
              const { error: fallbackErr } = await supabase.from('orders').update({ notes: updatedNotes }).eq('id', orderId);
              if (fallbackErr) throw fallbackErr;
            }
          }
        } else if (depositColsSupported) {
          const { error: depositErr } = await supabase.from('orders').update({
            deposit_paid: paidAmount,
            remaining_balance: remainingBalance,
            notes: updatedNotes
          }).eq('id', orderId);
          if (depositErr) {
            if (isMissingOrderColumnError(depositErr)) depositColsSupported = false;
            const { error: fallbackErr } = await supabase.from('orders').update({ notes: updatedNotes }).eq('id', orderId);
            if (fallbackErr) throw fallbackErr;
          }
        } else {
          const { error: notesErr } = await supabase.from('orders').update({ notes: updatedNotes }).eq('id', orderId);
          if (notesErr) throw notesErr;
        }
      }
      const labelMap = { paid: 'Paid', partial: 'Partially Paid', unpaid: 'Unpaid' };
      addToast(`Payment marked as ${labelMap[validStatus]}`, 'success');
    } catch (err) {
      console.error('Payment update error:', err);
      addToast('Failed to update payment status', 'error');
      fetchOrders();
    }
  };

  const handleAddFilament = async (e) => {
    if (e) e.preventDefault();
    const cleanName = sanitizeFilamentName(newFilament.name);
    if (!cleanName) {
      addToast('Please enter a filament name', 'error');
      return;
    }
    const sellingRate = Number(newFilament.selling_rate);
    if (!Number.isFinite(sellingRate) || sellingRate <= 0) {
      addToast('Please enter a selling rate greater than 0', 'error');
      return;
    }
    const costVal = Number(newFilament.cost);
    if (!Number.isFinite(costVal) || costVal < 0) {
      addToast('Please enter a valid cost (0 or greater)', 'error');
      return;
    }
    const key = makeFilamentKey(cleanName);
    const currentMaterials = materialsRef.current || {};
    const hasDuplicate =
      Boolean(currentMaterials[key]) ||
      Object.values(currentMaterials).some(
        m => m && m.name && m.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
    if (hasDuplicate) {
      addToast('A filament with this key or name already exists', 'error');
      return;
    }
    const updated = {
      ...currentMaterials,
      [key]: {
        name: cleanName,
        selling_rate: sellingRate,
        cost: costVal,
        in_stock: true
      }
    };
    setMaterials(updated);
    setNewFilament({ name: '', selling_rate: 3.5, cost: 0.66 });
    setIsAddFilamentOpen(false);
    markPricingDirty();
    await handleSaveFinancials(null, updated, {
      toastMessage: `Added "${cleanName}" and published live`
    });
  };

  const handleDeleteFilament = async (key, matName) => {
    const currentMaterials = materialsRef.current || {};
    if (Object.keys(currentMaterials).length <= 1) {
      addToast('Must keep at least one active filament', 'error');
      return;
    }
    if (!window.confirm(`Permanently delete filament "${matName}" from workshop and ordering website?`)) return;
    const updated = { ...currentMaterials };
    delete updated[key];
    setMaterials(updated);
    markPricingDirty();
    await handleSaveFinancials(null, updated, {
      toastMessage: `Deleted "${matName}" from workshop and website`
    });
  };

  const handleToggleFilamentStock = async (key) => {
    const currentMaterials = materialsRef.current || {};
    const current = currentMaterials[key];
    if (!current) return;
    const nextStock = current.in_stock === false ? true : false;
    const updated = {
      ...currentMaterials,
      [key]: {
        ...current,
        in_stock: nextStock
      }
    };
    setMaterials(updated);
    markPricingDirty();
    await handleSaveFinancials(null, updated, {
      toastMessage: `${current.name} marked as ${nextStock ? 'In Stock' : 'Restocking Soon'}`
    });
  };

  const handleAddColor = (e) => {
    if (e) e.preventDefault();
    const trimmed = (newColorInput || '').trim();
    if (!trimmed) {
      addToast('Please enter a color name', 'error');
      return;
    }
    if (colorsList.some(c => c.toLowerCase() === trimmed.toLowerCase())) {
      addToast('A color with this name already exists', 'error');
      return;
    }
    const updated = [...colorsList, trimmed];
    setColorsList(updated);
    setNewColorInput('');
    setIsAddColorOpen(false);
    markPricingDirty();
    addToast(`Added ${trimmed}. Click Save Parameters to publish live.`, 'info');
  };

  const handleDeleteColor = (colorToDelete) => {
    if (colorsList.length <= 1) {
      addToast('Must keep at least one active color', 'error');
      return;
    }
    const updated = colorsList.filter(c => c !== colorToDelete);
    setColorsList(updated);
    markPricingDirty();
    addToast(`Removed ${colorToDelete}. Click Save Parameters to publish live.`, 'info');
  };

  const handleSaveFinancials = async (e, overrideMaterials = null, options = {}) => {
    if (e) e.preventDefault();
    const seq = ++saveSeqRef.current;
    setSavingSettings(true);
    try {
      const rawMaterials = overrideMaterials || materialsRef.current || {};
      const nextMaterials = {};
      Object.entries(rawMaterials).forEach(([k, mat]) => {
        if (!mat || typeof mat !== 'object') return;
        const fallbackName = savedMaterialsRef.current?.[k]?.name || k;
        const cleanName = sanitizeFilamentName(mat.name) || sanitizeFilamentName(fallbackName) || k;
        const parsedRate = Number(mat.selling_rate);
        const fallbackRate = Number(savedMaterialsRef.current?.[k]?.selling_rate);
        const safeRate = Number.isFinite(parsedRate) && parsedRate > 0
          ? parsedRate
          : (Number.isFinite(fallbackRate) && fallbackRate > 0 ? fallbackRate : 3.5);
        const parsedCost = Number(mat.cost);
        const safeCost = Number.isFinite(parsedCost) && parsedCost >= 0 ? parsedCost : 0.66;
        nextMaterials[k] = {
          name: cleanName,
          selling_rate: safeRate,
          cost: safeCost,
          in_stock: mat.in_stock !== false
        };
      });

      const microFlat = Number(pricingSettings.micro_order_flat_price ?? DEFAULT_PRICING_SETTINGS.micro_order_flat_price) || 50;
      const cleanedPricingSettings = {
        ...pricingSettings,
        pickup_minimum: microFlat,
        shipping_zones: normalizeShippingZones(pricingSettings.shipping_zones)
      };

      localStorage.setItem('etba3ly_pricing_settings', JSON.stringify(cleanedPricingSettings));
      localStorage.setItem('etba3ly_material_rates', JSON.stringify(nextMaterials));

      const materialsString = serializeFilamentCatalog(nextMaterials);
      const colorsString = colorsList.join(', ');

      const res = await saveSiteConfigPatch(
        supabase,
        config,
        {
          materials: materialsString,
          colors: colorsString
        },
        { pricingConfig: cleanedPricingSettings }
      );

      const hasSiteConfigPricingCol = Boolean(config && Object.prototype.hasOwnProperty.call(config, 'pricing_config'));
      const siteConfigStoresMaterials = Boolean(res.ok && config?.materials !== undefined);
      if (supabase && (!hasSiteConfigPricingCol || !res.ok)) {
        if (isOptionalTableAvailable('pricing_settings')) {
          try {
            const { error: psError, status: psStatus } = await supabase.from('pricing_settings').upsert({
              id: 'default',
              ...cleanedPricingSettings,
              updated_at: new Date().toISOString()
            });
            markOptionalTableResult('pricing_settings', { error: psError, status: psStatus });
          } catch {}
        }

        if (!siteConfigStoresMaterials && isOptionalTableAvailable('material_rates')) {
          try {
            const rows = Object.entries(nextMaterials).map(([material_key, mat]) => ({
              material_key,
              display_name: mat.name || material_key,
              selling_rate_per_gram: Number(mat.selling_rate) || 0,
              cost_per_gram: Number(mat.cost) || 0,
              is_active: mat.in_stock !== false,
              updated_at: new Date().toISOString()
            }));
            if (rows.length > 0) {
              const { error: mrError, status: mrStatus } = await supabase.from('material_rates').upsert(rows, { onConflict: 'material_key' });
              markOptionalTableResult('material_rates', { error: mrError, status: mrStatus });
            }
          } catch {}
        }
      }

      setConfig(res.config);
      setPricingSettings(cleanedPricingSettings);
      if (seq === saveSeqRef.current) {
        setMaterials(nextMaterials);
        propSetMaterials?.(nextMaterials);
      }

      if (!res.ok) {
        addToast(res.error || 'Failed to save pricing to cloud database.', 'error');
        return;
      }

      if (seq === saveSeqRef.current) {
        savedMaterialsRef.current = nextMaterials;
        materialsDirtyRef.current = false;
        setIsPricingDirty(false);
      }
      addToast(options?.toastMessage || 'Filaments, colors & pricing saved live', 'success');
    } catch (err) {
      console.error('Error saving pricing:', err);
      addToast('Failed to save pricing: ' + (err.message || err), 'error');
    } finally {
      completedSaveSeqRef.current = Math.max(completedSaveSeqRef.current, seq);
      if (seq === saveSeqRef.current) {
        setSavingSettings(false);
      }
    }
  };

  const handleCreateQuickOrder = async (e) => {
    e.preventDefault();
    if (creatingQuickOrder) return;
    const firstQuickError = quickOrderErrors.weightGrams || quickOrderErrors.printHours || quickOrderErrors.customPrice;
    if (firstQuickError) {
      addToast(firstQuickError, 'error');
      return;
    }
    const w = Number(quickOrder.weightGrams) || 0;
    const h = Number(quickOrder.printHours) || 0.5;
    const cleanMatName = Object.values(materials).find(m => m.name.toLowerCase() === String(quickOrder.material || '').toLowerCase())?.name || quickOrder.material || 'PLA';
    const delivery = normalizeDeliveryMode(quickOrder.deliveryMode);
    const assignedPrinter = quickOrder.printer || 'CC Abdalla';

    const calculatedQuote = calculateOrderQuote({
      items: [{ weightGrams: w, printHours: h, materialKey: cleanMatName }],
      deliveryMode: delivery,
      customSettings: pricingSettings,
      customMaterials: materials
    });

    const customPriceStr = String(quickOrder.customPrice ?? '').trim();
    let finalPrice = calculatedQuote.customerTotal;
    if (customPriceStr !== '') {
      const parsedCustom = evaluateMathExpression(customPriceStr, { precision: 2 });
      if (!parsedCustom.ok) {
        addToast(parsedCustom.error || 'Enter a valid custom price or math equation', 'error');
        return;
      }
      finalPrice = parsedCustom.value;
    }

    const trackingCode = 'ETB-' + Math.random().toString(36).substring(2, 7).toUpperCase();

    const qInfo = getOrderQuality(`[PROFILE:${quickOrder.tier || 'standard'}]`);
    const assignedNotes = setPrinterInNotes('', assignedPrinter);
    const withQualityNotes = setOrderQualityInNotes(assignedNotes, {
      tier: quickOrder.tier || 'standard',
      layerHeight: qInfo.layerHeight,
      infill: qInfo.infill,
      supports: true
    });
    const baseNotes = `${withQualityNotes} [DELIVERY:${delivery}] [HOURS:${h}]`.trim();
    const depositSync = setDepositAndBalanceInNotes(baseNotes, finalPrice);
    const enrichedNotes = setCustomerNotesInNotes(depositSync.notes, quickOrder.notes);

    const basePayload = {
      name: quickOrder.name || 'Direct Client',
      phone: quickOrder.phone || '01000000000',
      email: 'direct@etba3ly.store',
      ordername: quickOrder.orderName || 'Workshop Print Job',
      material: cleanMatName,
      color: 'Standard',
      notes: enrichedNotes,
      status: 'queued',
      weightgrams: w,
      totalprice: finalPrice,
      tracking_code: trackingCode,
      createdat: new Date().toISOString()
    };
    const dbPayload = {
      ...basePayload,
      ...(depositColsSupported ? {
        deposit_required: depositSync.deposit,
        remaining_balance: depositSync.remaining
      } : {}),
      ...(deliveryModeColSupported ? {
        delivery_mode: delivery
      } : {})
    };

    setCreatingQuickOrder(true);
    try {
      let insertedRow = null;
      if (supabase) {
        let payloadToSend = { ...dbPayload };
        let insertErr = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          const res = await supabase.from('orders').insert([payloadToSend]).select().single();
          insertedRow = res.data || null;
          insertErr = res.error;
          if (!insertErr || !isMissingOrderColumnError(insertErr)) break;
          const msg = insertErr.message || '';
          let stripped = false;
          if (/delivery_mode/i.test(msg) && 'delivery_mode' in payloadToSend) {
            deliveryModeColSupported = false;
            delete payloadToSend.delivery_mode;
            stripped = true;
          }
          if (/deposit_required|remaining_balance/i.test(msg) && ('deposit_required' in payloadToSend || 'remaining_balance' in payloadToSend)) {
            depositColsSupported = false;
            delete payloadToSend.deposit_required;
            delete payloadToSend.remaining_balance;
            stripped = true;
          }
          if (!stripped) {
            const retry = await supabase.from('orders').insert([basePayload]).select().single();
            insertedRow = retry.data || null;
            insertErr = retry.error;
            break;
          }
        }
        if (insertErr) throw insertErr;
      }

      if (insertedRow && isPersistedOrderId(insertedRow.id)) {
        const finalRow = {
          ...insertedRow,
          deposit_paid: Number(insertedRow.deposit_paid || 0),
          deposit_required: insertedRow.deposit_required ?? depositSync.deposit,
          remaining_balance: insertedRow.remaining_balance ?? finalPrice,
          delivery_mode: getDeliveryModeFromOrder({ ...insertedRow, notes: insertedRow.notes || enrichedNotes }),
          printhours: insertedRow.printhours ?? h
        };
        setOrders(prev => [finalRow, ...prev.filter(o => o.id !== finalRow.id && o.tracking_code !== finalRow.tracking_code)]);
        setSelectedOrder(finalRow);
      } else {
        await fetchOrders();
      }

      setIsQuickAddOpen(false);
      setQuickOrder({
        name: '',
        phone: '',
        orderName: '',
        weightGrams: 30,
        printHours: 1.5,
        material: getDefaultCatalogMaterialName(materials),
        printer: 'CC Abdalla',
        tier: 'standard',
        customPrice: '',
        deliveryMode: 'pickup',
        notes: ''
      });
      addToast(`Order assigned to ${assignedPrinter}`, 'success');
    } catch (err) {
      console.error('Failed to log order:', err);
      addToast('Error saving order to database: ' + (err.message || err), 'error');
      fetchOrders();
    } finally {
      setCreatingQuickOrder(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // Minimalist Fleet Metrics (Mazen vs Abdalla)
  // ─────────────────────────────────────────────────────────────
  const fleetData = useMemo(() => {
    let abdallaHours = 0;
    let abdallaGrams = 0;
    let abdallaRevenue = 0;
    let abdallaCosts = 0;
    let abdallaActiveJob = null;

    let mazenHours = 0;
    let mazenGrams = 0;
    let mazenRevenue = 0;
    let mazenCosts = 0;
    let mazenActiveJob = null;

    let totalFleetHours = 0;

    orders.forEach(o => {
      const isDone = o.status === 'done' || o.status === 'completed';
      const isPrinting = o.status === 'printing';
      const printer = getPrinterFromNotes(o.notes);
      const w = Number(o.weightgrams) || 0;
      const h = getOrderPrintHours(o);
      const rev = Number(o.totalprice) || 0;

      const matCostRate = resolveMaterialRateEntry(materials, o.material || 'pla').cost;
      const materialCost = w * matCostRate;
      const directCost = materialCost;

      if (isPrinting) {
        if (printer === 'CC Abdalla') abdallaActiveJob = o;
        if (printer === 'CC Mazen') mazenActiveJob = o;
      }

      if (isDone || isPrinting) {
        totalFleetHours += h;
        if (printer === 'CC Abdalla') {
          abdallaHours += h;
          abdallaGrams += w;
          abdallaRevenue += rev;
          abdallaCosts += directCost;
        } else if (printer === 'CC Mazen') {
          mazenHours += h;
          mazenGrams += w;
          mazenRevenue += rev;
          mazenCosts += directCost;
        }
      }
    });

    const abdallaProfit = abdallaRevenue - abdallaCosts;
    const mazenProfit = mazenRevenue - mazenCosts;
    const totalNetProfit = abdallaProfit + mazenProfit;

    const partnerDistributions = calculatePartnerDistributions(totalNetProfit, pricingSettings);

    return {
      abdalla: {
        name: 'CC Abdalla',
        partner: 'Abdalla',
        hours: Math.round(abdallaHours * 10) / 10,
        grams: Math.round(abdallaGrams),
        revenue: Math.round(abdallaRevenue * 100) / 100,
        profit: Math.round(abdallaProfit * 100) / 100,
        activeJob: abdallaActiveJob
      },
      mazen: {
        name: 'CC Mazen',
        partner: 'Mazen',
        hours: Math.round(mazenHours * 10) / 10,
        grams: Math.round(mazenGrams),
        revenue: Math.round(mazenRevenue * 100) / 100,
        profit: Math.round(mazenProfit * 100) / 100,
        activeJob: mazenActiveJob
      },
      totalFleetHours: Math.round(totalFleetHours * 10) / 10,
      totalNetProfit: Math.round(totalNetProfit * 100) / 100,
      partnerDistributions
    };
  }, [orders, pricingSettings, materials]);

  // ─────────────────────────────────────────────────────────────
  // Weekly Production Analytics (Goal Tracking)
  // ─────────────────────────────────────────────────────────────
  const weeklyAnalytics = useMemo(() => {
    const goal = Math.max(10, Number(pricingSettings.weekly_grams_goal) || 500);
    const now = new Date();

    // Start of current week (Monday 00:00:00.000)
    const dayOfWeek = now.getDay();
    const distanceToMonday = (dayOfWeek + 6) % 7;
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - distanceToMonday, 0, 0, 0, 0);
    const startOfWeekMs = startOfWeek.getTime();
    const endOfWeek = new Date(startOfWeek.getTime() + 7 * 86400000 - 1);

    let thisWeekGrams = 0;
    let thisWeekAbdallaGrams = 0;
    let thisWeekMazenGrams = 0;
    let thisWeekOtherGrams = 0;
    let thisWeekRevenue = 0;
    let thisWeekDirectCost = 0;
    let thisWeekOrders = [];

    // Daily breakdown for current week Mon-Sun (7 days)
    const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dailyBreakdown = dayLabels.map((name, i) => {
      const d = new Date(startOfWeek.getTime() + i * 86400000);
      return {
        day: name,
        dateFormatted: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        isToday: d.toDateString() === now.toDateString(),
        isPastOrToday: d <= now,
        totalGrams: 0,
        abdallaGrams: 0,
        mazenGrams: 0,
        revenue: 0
      };
    });

    orders.forEach(o => {
      if (!isOrderDoneStatus(o.status)) return;

      const effectiveDate = getOrderWeeklyGoalDate(o);
      const orderMs = effectiveDate ? effectiveDate.getTime() : 0;
      const w = Number(o.weightgrams) || 0;
      const rev = Number(o.totalprice) || 0;
      const printer = getPrinterFromNotes(o.notes);

      const matCostRate = resolveMaterialRateEntry(materials, o.material || 'pla').cost;
      const directCost = w * matCostRate;

      // Match current week using Completed At (falling back to Created At only for legacy unrecorded completed orders)
      if (orderMs >= startOfWeekMs && orderMs <= endOfWeek.getTime()) {
        thisWeekGrams += w;
        thisWeekRevenue += rev;
        thisWeekDirectCost += directCost;
        thisWeekOrders.push(o);

        if (printer === 'CC Abdalla') {
          thisWeekAbdallaGrams += w;
        } else if (printer === 'CC Mazen') {
          thisWeekMazenGrams += w;
        } else {
          thisWeekOtherGrams += w;
        }

        const dayIdx = Math.floor((orderMs - startOfWeekMs) / 86400000);
        if (dayIdx >= 0 && dayIdx < 7) {
          dailyBreakdown[dayIdx].totalGrams += w;
          dailyBreakdown[dayIdx].revenue += rev;
          if (printer === 'CC Abdalla') dailyBreakdown[dayIdx].abdallaGrams += w;
          else if (printer === 'CC Mazen') dailyBreakdown[dayIdx].mazenGrams += w;
        }
      }
    });

    const percentAchieved = goal > 0 ? Math.min(100, Math.round((thisWeekGrams / goal) * 100)) : 0;
    const remainingGrams = Math.max(0, goal - thisWeekGrams);
    const isGoalMet = thisWeekGrams >= goal;
    const thisWeekProfit = thisWeekRevenue - thisWeekDirectCost;

    return {
      goal,
      thisWeekGrams: Math.round(thisWeekGrams * 10) / 10,
      thisWeekAbdallaGrams: Math.round(thisWeekAbdallaGrams * 10) / 10,
      thisWeekMazenGrams: Math.round(thisWeekMazenGrams * 10) / 10,
      thisWeekOtherGrams: Math.round(thisWeekOtherGrams * 10) / 10,
      percentAchieved,
      remainingGrams: Math.round(remainingGrams * 10) / 10,
      isGoalMet,
      thisWeekRevenue: Math.round(thisWeekRevenue * 100) / 100,
      thisWeekDirectCost: Math.round(thisWeekDirectCost * 100) / 100,
      thisWeekProfit: Math.round(thisWeekProfit * 100) / 100,
      thisWeekOrders: thisWeekOrders.sort((a, b) => (getOrderWeeklyGoalDate(b)?.getTime() || 0) - (getOrderWeeklyGoalDate(a)?.getTime() || 0)),
      dailyBreakdown,
      weekRangeFormatted: `${startOfWeek.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${endOfWeek.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
    };
  }, [orders, pricingSettings.weekly_grams_goal, materials]);

  // 4 Apple Top Metric Counters
  const orderCounts = useMemo(() => {
    let total = orders.length;
    let queued = 0;
    let printing = 0;
    let completed = 0;
    orders.forEach(o => {
      const s = (o.status || '').toLowerCase().trim();
      if (s === 'queued') queued++;
      else if (s === 'printing') printing++;
      else if (s === 'done' || s === 'completed' || s === 'delivered') completed++;
    });
    return { total, queued, printing, completed };
  }, [orders]);

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      if (statusFilter !== 'all') {
        const s = (o.status || '').toLowerCase().trim();
        if (statusFilter === 'done') {
          if (s !== 'done' && s !== 'completed' && s !== 'delivered') return false;
        } else if (s !== statusFilter) {
          return false;
        }
      }
      const p = getPrinterFromNotes(o.notes);
      if (printerFilter !== 'all') {
        if (printerFilter === 'CC Abdalla' && p !== 'CC Abdalla') return false;
        if (printerFilter === 'CC Mazen' && p !== 'CC Mazen') return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          (o.name || '').toLowerCase().includes(q) ||
          (o.ordername || '').toLowerCase().includes(q) ||
          (o.phone || '').includes(q) ||
          (o.tracking_code || '').toLowerCase().includes(q) ||
          getCleanCustomerNotes(o).toLowerCase().includes(q) ||
          String(o.id || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, statusFilter, printerFilter, searchQuery]);

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      minHeight: '100vh',
      background: theme.bg,
      color: theme.text,
      fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif',
      WebkitFontSmoothing: 'antialiased',
      transition: 'background 0.2s, color 0.2s'
    }}>
      {/* ───────────────────────────────────────────────────────────── */}
      {/* 1. APPLE TOP NAVIGATION BAR */}
      {/* ───────────────────────────────────────────────────────────── */}
      <header style={{
        background: theme.canvas,
        borderBottom: `1px solid ${theme.border}`,
        position: 'sticky',
        top: 0,
        zIndex: 100
      }}>
        {/* Top Header Row */}
        <div style={{
          height: isMobile ? 48 : 52,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: isMobile ? '0 12px' : '0 24px'
        }}>
          {/* Brand */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <img
              src={getAssetPath(isAppleDark ? "logo-dark.svg" : "logo-light.svg")}
              alt="Etba3ly"
              style={{ height: isMobile ? 22 : 26, width: 'auto', display: 'block' }}
            />
            <span style={{
              fontSize: 9.5,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              padding: '2px 6px',
              borderRadius: 980,
              background: isAppleDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)',
              color: theme.textSecondary
            }}>
              Business
            </span>
          </div>

          {/* Desktop Navigation */}
          {!isMobile && (
            <nav style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {[
                { id: 'orders', label: 'Orders' },
                { id: 'store', label: 'Store' },
                { id: 'fleet', label: 'Devices' },
                { id: 'partners', label: 'Finance' },
                { id: 'settings', label: 'Settings' }
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveNav(tab.id)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 980,
                    fontSize: 13,
                    fontWeight: activeNav === tab.id ? 600 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    background: activeNav === tab.id ? theme.buttonSecondaryBg : 'transparent',
                    color: activeNav === tab.id ? theme.text : theme.textSecondary
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          )}

          {/* User / Theme / Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 6 : 10 }}>
            <button
              onClick={toggleAppleTheme}
              title={isAppleDark ? 'Switch to Apple Business Light' : 'Switch to Apple Pro Dark'}
              style={{
                width: isMobile ? 30 : 32,
                height: isMobile ? 30 : 32,
                borderRadius: 980,
                border: `1px solid ${theme.border}`,
                background: theme.surface,
                color: theme.text,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {isAppleDark ? <Icons.Sun /> : <Icons.Moon />}
            </button>

            <button
              onClick={() => setIsQuickAddOpen(true)}
              style={{
                padding: isMobile ? '5px 10px' : '6px 14px',
                borderRadius: 980,
                fontSize: 12,
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: theme.buttonPrimaryBg,
                color: theme.buttonPrimaryText,
                whiteSpace: 'nowrap'
              }}
            >
              {isMobile ? '+ Order' : '+ New Order'}
            </button>

            <button
              onClick={handleAdminLogout}
              style={{
                padding: isMobile ? '5px 8px' : '6px 12px',
                borderRadius: 980,
                fontSize: 12,
                fontWeight: 500,
                border: `1px solid ${theme.border}`,
                background: 'transparent',
                color: theme.textSecondary,
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              Sign Out
            </button>
          </div>
        </div>

        {/* Mobile Horizontal Scrollable Segmented Navigation */}
        {isMobile && (
          <nav style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 10px 8px',
            overflowX: 'auto',
            WebkitOverflowScrolling: 'touch',
            scrollbarWidth: 'none',
            borderTop: `1px solid ${theme.borderSubtle}`
          }}>
            {[
              { id: 'orders', label: 'Orders' },
              { id: 'store', label: 'Store' },
              { id: 'fleet', label: 'Devices' },
              { id: 'partners', label: 'Finance' },
              { id: 'settings', label: 'Settings' }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveNav(tab.id)}
                style={{
                  padding: '5px 12px',
                  borderRadius: 980,
                  fontSize: 12,
                  fontWeight: activeNav === tab.id ? 600 : 500,
                  border: 'none',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  transition: 'all 0.15s ease',
                  background: activeNav === tab.id ? (isAppleDark ? '#2c2c2e' : '#e5e5ea') : 'transparent',
                  color: activeNav === tab.id ? theme.text : theme.textSecondary
                }}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        )}
      </header>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* 2. MAIN APP CONTAINER (DATA TABLE + SLIDE-OUT INSPECTOR SHEET) */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div style={{
        display: 'flex',
        flex: 1,
        minHeight: isMobile ? 'auto' : 'calc(100vh - 52px)',
        position: 'relative',
        width: '100%',
        maxWidth: '100vw',
        overflowX: 'hidden'
      }}>
        {/* Main Content Area */}
        <div style={{
          flex: 1,
          padding: isMobile ? '14px 12px 28px' : '24px 32px',
          overflowY: 'auto',
          minWidth: 0,
          maxWidth: '100%',
          boxSizing: 'border-box'
        }}>
          {/* Subheader / Action Bar */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: isMobile ? 'stretch' : 'center',
            marginBottom: isMobile ? 14 : 20,
            flexDirection: isMobile ? 'column' : 'row',
            gap: isMobile ? 12 : 16
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
              <div>
                <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', margin: 0, color: theme.text }}>
                  {activeNav === 'orders' && 'Orders'}
                  {activeNav === 'store' && 'Ready-Made Store'}
                  {activeNav === 'fleet' && 'Devices'}
                  {activeNav === 'partners' && 'Finance & Production Goals'}
                  {activeNav === 'settings' && 'Workshop Settings'}
                </h1>
                <span style={{ fontSize: 13, color: theme.textSecondary, marginTop: 2, display: 'inline-block' }}>
                  {activeNav === 'orders' && `${filteredOrders.length} orders configured`}
                  {activeNav === 'store' && 'Manage ready-made items, fixed prices, photos, and color options'}
                  {activeNav === 'fleet' && '2 CoreXY Elegoo Centauri Carbon devices active'}
                  {activeNav === 'partners' && `Weekly target: ${weeklyAnalytics.goal}g · Track partner production and direct earnings`}
                  {activeNav === 'settings' && 'Dynamic pricing rates and CMS settings'}
                </span>
              </div>

              {/* 4 Small Apple Metric Boxes */}
              {activeNav === 'orders' && (
                <div style={{
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  overflowX: 'auto',
                  WebkitOverflowScrolling: 'touch',
                  scrollbarWidth: 'none',
                  maxWidth: isMobile ? '100%' : 'auto',
                  paddingBottom: isMobile ? 4 : 0
                }}>
                  {[
                    { id: 'total', label: 'Total', count: orderCounts.total, filter: 'all' },
                    { id: 'queued', label: 'Queued', count: orderCounts.queued, filter: 'queued', dot: '#2997ff' },
                    { id: 'printing', label: 'Printing', count: orderCounts.printing, filter: 'printing', dot: theme.statusOrange },
                    { id: 'completed', label: 'Completed', count: orderCounts.completed, filter: 'done', dot: theme.statusGreen }
                  ].map(box => {
                    const isActive = box.filter === 'all'
                      ? statusFilter === 'all'
                      : statusFilter === box.filter;
                    return (
                      <button
                        key={box.id}
                        type="button"
                        onClick={() => setStatusFilter(prev => (prev === box.filter && box.filter !== 'all' ? 'all' : box.filter))}
                        title={`Filter by ${box.label} orders`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: isMobile ? '4px 8px' : '5px 10px',
                          borderRadius: 8,
                          background: isActive
                            ? (isAppleDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)')
                            : theme.surface,
                          border: `1px solid ${isActive ? (isAppleDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(0, 0, 0, 0.3)') : theme.border}`,
                          color: theme.text,
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                          outline: 'none',
                          flexShrink: 0,
                          boxShadow: isActive ? (isAppleDark ? '0 1px 4px rgba(0,0,0,0.4)' : '0 1px 3px rgba(0,0,0,0.06)') : 'none',
                          userSelect: 'none'
                        }}
                      >
                        {box.dot && (
                          <span style={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            background: box.dot,
                            flexShrink: 0
                          }} />
                        )}
                        <span style={{
                          fontSize: 11,
                          fontWeight: 600,
                          letterSpacing: '0.04em',
                          textTransform: 'uppercase',
                          color: isActive ? theme.text : theme.textSecondary
                        }}>
                          {box.label}
                        </span>
                        <span style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: isActive ? (isAppleDark ? '#ffffff' : '#000000') : theme.text,
                          background: isActive
                            ? (isAppleDark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.1)')
                            : (isAppleDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)'),
                          padding: '1px 6px',
                          borderRadius: 980,
                          minWidth: 16,
                          textAlign: 'center'
                        }}>
                          {box.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Orders specific filters */}
            {activeNav === 'orders' && (
              <div style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                flexWrap: isMobile ? 'wrap' : 'nowrap',
                width: isMobile ? '100%' : 'auto',
                flexShrink: 0
              }}>
                {/* Search */}
                <div style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  background: theme.surface,
                  border: `1px solid ${theme.border}`,
                  borderRadius: 8,
                  padding: '5px 10px',
                  flex: isMobile ? '1 1 100%' : 'initial'
                }}>
                  <Icons.Search />
                  <input
                    type="text"
                    placeholder="Search orders..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: theme.text,
                      fontSize: 13,
                      paddingLeft: 8,
                      outline: 'none',
                      width: isMobile ? '100%' : 180
                    }}
                  />
                </div>

                {/* Status Segmented Pill */}
                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    background: theme.surface,
                    border: `1px solid ${theme.border}`,
                    color: theme.text,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    flex: isMobile ? '1 1 calc(50% - 4px)' : 'initial'
                  }}
                >
                  <option value="all">All Statuses</option>
                  <option value="queued">Queued</option>
                  <option value="approved">Approved</option>
                  <option value="printing">Printing</option>
                  <option value="done">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>

                <select
                  value={printerFilter}
                  onChange={e => setPrinterFilter(e.target.value)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    background: theme.surface,
                    border: `1px solid ${theme.border}`,
                    color: theme.text,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    flex: isMobile ? '1 1 calc(50% - 4px)' : 'initial'
                  }}
                >
                  <option value="all">All Hardware</option>
                  <option value="CC Abdalla">CC Abdalla (Abdalla)</option>
                  <option value="CC Mazen">CC Mazen (Mazen)</option>
                </select>

                <button
                  onClick={exportCSV}
                  title="Export orders to CSV"
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 500,
                    border: `1px solid ${theme.border}`,
                    background: theme.surface,
                    color: theme.text,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    flex: isMobile ? '1 1 100%' : 'initial'
                  }}
                >
                  Export CSV
                </button>
              </div>
            )}
          </div>

          {/* ───────────────────────────────────────────────────────── */}
          {/* VIEW: ORDERS (RESPONSIVE CARDS ON PHONE, FULL TABLE ON DESKTOP) */}
          {/* ───────────────────────────────────────────────────────── */}
          {activeNav === 'orders' && (
            isMobile ? (
              /* Mobile Order Cards (No squishing, fits phone 100%) */
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {filteredOrders.length === 0 ? (
                  <div style={{
                    padding: '36px 16px',
                    textAlign: 'center',
                    background: theme.surface,
                    borderRadius: 12,
                    border: `1px solid ${theme.border}`,
                    color: theme.textSecondary,
                    fontSize: 13
                  }}>
                    No orders found.
                  </div>
                ) : (
                  filteredOrders.map(order => {
                    const isSelected = selectedOrder?.id === order.id;
                    const printer = getPrinterFromNotes(order.notes) || 'Unassigned';
                    const weight = Number(order.weightgrams) || 0;
                    const price = Number(order.totalprice) || 0;
                    const paymentInfo = getOrderPaymentInfo(order);
                    const qualityInfo = getOrderQuality(order);
                    const customerNote = getCleanCustomerNotes(order);

                    let statusColor = theme.textSecondary;
                    if (order.status === 'approved') statusColor = '#06b6d4';
                    if (order.status === 'printing') statusColor = theme.statusOrange;
                    if (order.status === 'done') statusColor = theme.statusGreen;
                    if (order.status === 'cancelled') statusColor = theme.statusRed;

                    return (
                      <div
                        key={order.id}
                        onClick={() => setSelectedOrder(order)}
                        style={{
                          background: isSelected ? (isAppleDark ? '#2c2c2e' : '#f0f0f5') : theme.surface,
                          borderRadius: 12,
                          border: `1px solid ${isSelected ? theme.accent : theme.border}`,
                          padding: '14px 14px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {/* Header: Title & Status */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 600, fontSize: 14, color: theme.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {order.ordername || 'Custom 3D Print'}
                            </div>
                            <div style={{ fontSize: 11.5, color: theme.textSecondary, marginTop: 2 }}>
                              {order.name || 'Client'} · {order.tracking_code || `#${String(order.id).slice(0, 6)}`}
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                            <span style={{ width: 7, height: 7, borderRadius: '50%', background: statusColor }} />
                            <span style={{ fontSize: 11, fontWeight: 600, textTransform: 'capitalize', color: theme.text }}>
                              {order.status}
                            </span>
                          </div>
                        </div>

                        {/* Middle: Quality Badge & Specs */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          <span style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 6,
                            background: qualityInfo.tier === 'professional'
                              ? (isAppleDark ? 'rgba(175, 82, 222, 0.2)' : 'rgba(175, 82, 222, 0.12)')
                              : qualityInfo.tier === 'economy'
                              ? (isAppleDark ? 'rgba(255, 159, 10, 0.2)' : 'rgba(255, 149, 0, 0.12)')
                              : (isAppleDark ? 'rgba(41, 151, 255, 0.2)' : 'rgba(0, 113, 227, 0.12)'),
                            color: qualityInfo.tier === 'professional' ? '#af52de' : qualityInfo.tier === 'economy' ? theme.statusOrange : theme.accent,
                            letterSpacing: '0.02em'
                          }}>
                            {qualityInfo.label}
                          </span>
                          <span style={{ fontSize: 11.5, color: theme.textSecondary }}>
                            {order.material || 'PLA'} · {weight}g · {qualityInfo.infill}% infill
                          </span>
                        </div>

                        {customerNote && (
                          <div
                            title={customerNote}
                            style={{
                              fontSize: 11.5,
                              lineHeight: 1.4,
                              color: theme.text,
                              background: isAppleDark ? 'rgba(255, 159, 10, 0.1)' : 'rgba(255, 149, 0, 0.08)',
                              border: `1px solid ${isAppleDark ? 'rgba(255, 159, 10, 0.25)' : 'rgba(255, 149, 0, 0.22)'}`,
                              borderRadius: 8,
                              padding: '6px 9px',
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              wordBreak: 'break-word'
                            }}
                          >
                            <span style={{ fontWeight: 700, color: theme.statusOrange, marginRight: 5 }}>Note:</span>
                            {customerNote}
                          </div>
                        )}

                        {/* Footer: Device & Price & Payment */}
                        <div style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          paddingTop: 8,
                          borderTop: `1px solid ${theme.borderSubtle}`
                        }}>
                          <span style={{
                            fontSize: 11.5,
                            fontWeight: 500,
                            color: printer.includes('Abdalla') ? theme.accent : printer.includes('Mazen') ? '#af52de' : theme.textSecondary
                          }}>
                            {printer}
                          </span>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{
                              fontSize: 10,
                              fontWeight: 600,
                              padding: '1px 6px',
                              borderRadius: 4,
                              background: paymentInfo.status === 'paid'
                                ? (isAppleDark ? 'rgba(48, 209, 88, 0.15)' : 'rgba(52, 199, 89, 0.12)')
                                : paymentInfo.status === 'partial'
                                ? (isAppleDark ? 'rgba(255, 159, 10, 0.15)' : 'rgba(255, 149, 0, 0.12)')
                                : (isAppleDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)'),
                              color: paymentInfo.status === 'paid'
                                ? theme.statusGreen
                                : paymentInfo.status === 'partial'
                                ? theme.statusOrange
                                : theme.textSecondary,
                              textTransform: 'uppercase'
                            }}>
                              {paymentInfo.status === 'paid' ? 'Paid' : paymentInfo.status === 'partial' ? 'Partial' : 'Unpaid'}
                            </span>
                            <span style={{ fontWeight: 700, fontSize: 13.5, color: theme.text }}>
                              {price.toFixed(2)} EGP
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              /* Desktop Table with scroll wrapper */
              <div style={{
                background: theme.surface,
                borderRadius: 12,
                border: `1px solid ${theme.border}`,
                overflowX: 'auto',
                WebkitOverflowScrolling: 'touch'
              }}>
                <table style={{ width: '100%', minWidth: 620, borderCollapse: 'collapse', textAlign: 'left', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{
                      borderBottom: `1px solid ${theme.border}`,
                      color: theme.textSecondary,
                      fontSize: 11,
                      fontWeight: 600,
                      letterSpacing: '0.04em',
                      textTransform: 'uppercase'
                    }}>
                      <th style={{ padding: '10px 12px' }}>Name / Details</th>
                      <th style={{ padding: '10px 12px' }}>Specs</th>
                      <th style={{ padding: '10px 12px' }}>Device</th>
                      <th style={{ padding: '10px 12px' }}>Price</th>
                      <th style={{ padding: '10px 12px' }}>Status</th>
                      <th style={{ padding: '10px 12px', textAlign: 'right' }}>Open</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ padding: '48px 18px', textAlign: 'center', color: theme.textSecondary, fontSize: 13 }}>
                          No orders found.
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map(order => {
                        const isSelected = selectedOrder?.id === order.id;
                        const printer = getPrinterFromNotes(order.notes) || 'Unassigned';
                        const weight = Number(order.weightgrams) || 0;
                        const price = Number(order.totalprice) || 0;
                        const paymentInfo = getOrderPaymentInfo(order);
                        const qualityInfo = getOrderQuality(order);
                        const customerNote = getCleanCustomerNotes(order);

                        let statusColor = theme.textSecondary;
                        if (order.status === 'approved') statusColor = '#06b6d4';
                        if (order.status === 'printing') statusColor = theme.statusOrange;
                        if (order.status === 'done') statusColor = theme.statusGreen;
                        if (order.status === 'cancelled') statusColor = theme.statusRed;

                        return (
                          <tr
                            key={order.id}
                            onClick={() => setSelectedOrder(order)}
                            style={{
                              borderBottom: `1px solid ${theme.borderSubtle}`,
                              cursor: 'pointer',
                              background: isSelected ? (isAppleDark ? '#2c2c2e' : '#f0f0f5') : 'transparent',
                              transition: 'background 0.1s ease'
                            }}
                          >
                            {/* Name / Customer */}
                            <td style={{ padding: '12px 12px' }}>
                              <div style={{ fontWeight: 600, color: theme.text }}>{order.ordername || 'Custom 3D Print'}</div>
                              <div style={{ fontSize: 11.5, color: theme.textSecondary, marginTop: 2 }}>
                                {order.name || 'Client'} · {order.tracking_code || `#${String(order.id).slice(0, 6)}`}
                              </div>
                              {customerNote && (
                                <div
                                  title={customerNote}
                                  style={{
                                    marginTop: 5,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    maxWidth: 210,
                                    padding: '2px 7px',
                                    borderRadius: 6,
                                    background: isAppleDark ? 'rgba(255, 159, 10, 0.1)' : 'rgba(255, 149, 0, 0.08)',
                                    border: `1px solid ${isAppleDark ? 'rgba(255, 159, 10, 0.25)' : 'rgba(255, 149, 0, 0.22)'}`,
                                    fontSize: 11,
                                    color: theme.text
                                  }}
                                >
                                  <span style={{ fontWeight: 700, color: theme.statusOrange, flexShrink: 0 }}>Note</span>
                                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {customerNote}
                                  </span>
                                </div>
                              )}
                            </td>

                            {/* Specifications & Quality */}
                            <td style={{ padding: '12px 12px' }}>
                              <div style={{ color: theme.text, fontWeight: 500 }}>
                                {order.material || 'PLA'} · {weight}g
                              </div>
                              <div style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>
                                ~{getOrderPrintHours(order).toFixed(1)} hrs
                              </div>
                              {/* Quality Setting Badge */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 5, flexWrap: 'wrap' }}>
                                <span style={{
                                  fontSize: 10,
                                  fontWeight: 600,
                                  padding: '2px 6px',
                                  borderRadius: 4,
                                  background: qualityInfo.tier === 'professional'
                                    ? (isAppleDark ? 'rgba(175, 82, 222, 0.2)' : 'rgba(175, 82, 222, 0.12)')
                                    : qualityInfo.tier === 'economy'
                                    ? (isAppleDark ? 'rgba(255, 159, 10, 0.2)' : 'rgba(255, 149, 0, 0.12)')
                                    : (isAppleDark ? 'rgba(41, 151, 255, 0.2)' : 'rgba(0, 113, 227, 0.12)'),
                                  color: qualityInfo.tier === 'professional' ? '#af52de' : qualityInfo.tier === 'economy' ? theme.statusOrange : theme.accent,
                                  letterSpacing: '0.02em'
                                }}>
                                  {qualityInfo.label}
                                </span>
                                <span style={{ fontSize: 10, color: theme.textSecondary }}>
                                  · {qualityInfo.infill}% infill
                                </span>
                              </div>
                            </td>

                            {/* Device Assigned */}
                            <td style={{ padding: '12px 12px', whiteSpace: 'nowrap' }}>
                              <span style={{
                                fontSize: 12,
                                fontWeight: 500,
                                color: printer.includes('Abdalla') ? theme.accent : printer.includes('Mazen') ? '#af52de' : theme.textSecondary
                              }}>
                                {printer}
                              </span>
                            </td>

                            {/* Price & Payment */}
                            <td style={{ padding: '12px 12px', whiteSpace: 'nowrap' }}>
                              <div style={{ fontWeight: 600, color: theme.text }}>{price.toFixed(2)} EGP</div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
                                <span style={{
                                  fontSize: 10,
                                  fontWeight: 600,
                                  padding: '1px 6px',
                                  borderRadius: 4,
                                  background: paymentInfo.status === 'paid'
                                    ? (isAppleDark ? 'rgba(48, 209, 88, 0.15)' : 'rgba(52, 199, 89, 0.12)')
                                    : paymentInfo.status === 'partial'
                                    ? (isAppleDark ? 'rgba(255, 159, 10, 0.15)' : 'rgba(255, 149, 0, 0.12)')
                                    : (isAppleDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)'),
                                  color: paymentInfo.status === 'paid'
                                    ? theme.statusGreen
                                    : paymentInfo.status === 'partial'
                                    ? theme.statusOrange
                                    : theme.textSecondary,
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.03em'
                                }}>
                                  {paymentInfo.status === 'paid' ? 'Paid' : paymentInfo.status === 'partial' ? 'Partial' : 'Unpaid'}
                                </span>
                              </div>
                            </td>

                            {/* Status */}
                            <td style={{ padding: '12px 12px', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ width: 6, height: 6, borderRadius: '50%', background: statusColor }} />
                                <span style={{ fontSize: 12, fontWeight: 500, textTransform: 'capitalize', color: theme.text }}>
                                  {order.status}
                                </span>
                              </div>
                            </td>

                            {/* Right Chevron */}
                            <td style={{ padding: '12px 12px', textAlign: 'right', color: theme.textMuted }}>
                              <Icons.ChevronRight />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )
          )}

          {activeNav === 'store' && (
            <AdminStoreManager
              storeConfig={storeConfig}
              workshopColors={colorsList.join(', ')}
              supabase={supabase}
              theme={theme}
              isAppleDark={isAppleDark}
              addToast={addToast}
              resolveAsset={getAssetPath}
              onSaveStoreConfig={async (nextStoreCfg) => {
                if (typeof onSaveStoreConfig === 'function') {
                  return await onSaveStoreConfig(nextStoreCfg);
                }
                const res = await saveSiteConfigPatch(supabase, config, {}, { storeConfig: nextStoreCfg });
                if (!res.ok) {
                  addToast(res.error || 'Failed to save store changes', 'error');
                  return false;
                }
                setConfig(res.config);
                addToast('Store catalog saved live!', 'success');
                return true;
              }}
            />
          )}

          {/* ───────────────────────────────────────────────────────── */}
          {/* VIEW: DEVICES (MINIMALIST APPLE TELEMETRY ROWS) */}
          {/* ───────────────────────────────────────────────────────── */}
          {activeNav === 'fleet' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {printerMonitor.cloudStatus === 'setup_needed' && (
                <div style={{
                  background: isAppleDark ? 'rgba(255, 159, 10, 0.1)' : 'rgba(255, 149, 0, 0.07)',
                  borderRadius: 12,
                  border: `1px solid ${isAppleDark ? 'rgba(255, 159, 10, 0.28)' : 'rgba(255, 149, 0, 0.26)'}`,
                  padding: isMobile ? '12px 14px' : '12px 18px',
                  display: 'flex',
                  flexDirection: isMobile ? 'column' : 'row',
                  alignItems: isMobile ? 'flex-start' : 'center',
                  justifyContent: 'space-between',
                  gap: 12
                }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: theme.text }}>
                      Cloud sync needs one-time Supabase table setup
                    </span>
                    <span style={{ fontSize: 12, color: theme.textSecondary }}>
                      Run the device_telemetry SQL in your Supabase SQL Editor, then click Retry.
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={handleCopyTelemetrySql}
                      style={{
                        minHeight: 34,
                        padding: '0 12px',
                        borderRadius: 8,
                        border: `1px solid ${theme.border}`,
                        background: theme.surface,
                        color: theme.text,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Copy SQL
                    </button>
                    <button
                      type="button"
                      onClick={printerMonitor.retryCloudSync}
                      style={{
                        minHeight: 34,
                        padding: '0 12px',
                        borderRadius: 8,
                        border: 'none',
                        background: theme.accent,
                        color: '#ffffff',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Retry
                    </button>
                  </div>
                </div>
              )}
              {[
                {
                  key: 'CC Abdalla',
                  title: 'Elegoo Centauri Carbon #1',
                  data: fleetData.abdalla,
                  profitColor: theme.accent
                },
                {
                  key: 'CC Mazen',
                  title: 'Elegoo Centauri Carbon #2',
                  data: fleetData.mazen,
                  profitColor: '#af52de'
                }
              ].map((device) => {
                const showMoney = canViewDeviceFinancials(device.key, signedInPartner);
                return (
                <div
                  key={device.key}
                  style={{
                    background: theme.surface,
                    borderRadius: 12,
                    border: `1px solid ${theme.border}`,
                    padding: isMobile ? '16px' : '20px 24px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 16
                  }}
                >
                  <div style={{
                    display: 'flex',
                    alignItems: isMobile ? 'stretch' : 'center',
                    justifyContent: 'space-between',
                    flexDirection: isMobile ? 'column' : 'row',
                    gap: 16
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <div style={{
                        width: 44,
                        height: 44,
                        borderRadius: 10,
                        background: theme.buttonSecondaryBg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: theme.text,
                        flexShrink: 0
                      }}>
                        <Icons.Fleet />
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 16, fontWeight: 600, color: theme.text }}>{device.title}</span>
                          <span style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: device.data.activeJob ? theme.statusOrange : theme.statusGreen,
                            flexShrink: 0
                          }} />
                          <span style={{ fontSize: 12, color: theme.textSecondary }}>
                            {device.data.activeJob ? 'Printing: ' + device.data.activeJob.ordername : 'Ready'}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
                          Assigned Partner: {device.data.partner} · CoreXY 0.4mm Nozzle
                        </div>
                      </div>
                    </div>

                    {/* Inline Telemetry Metrics */}
                    <div style={{
                      display: isMobile ? 'grid' : 'flex',
                      gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : undefined,
                      gap: isMobile ? 12 : 32,
                      alignItems: isMobile ? 'stretch' : 'center',
                      width: isMobile ? '100%' : 'auto'
                    }}>
                      <div>
                        <div style={{ fontSize: 11, color: theme.textSecondary, textTransform: 'uppercase' }}>Hours</div>
                        <div style={{ fontSize: 15, fontWeight: 600, color: theme.text, marginTop: 2 }}>{device.data.hours} hrs</div>
                      </div>
                      <div>
                        <div style={{ fontSize: 11, color: theme.textSecondary, textTransform: 'uppercase' }}>Extruded</div>
                        <div style={{ fontSize: 15, fontWeight: 600, color: theme.text, marginTop: 2 }}>{device.data.grams} g</div>
                      </div>
                      {showMoney ? (
                        <>
                          <div>
                            <div style={{ fontSize: 11, color: theme.textSecondary, textTransform: 'uppercase' }}>Revenue</div>
                            <div style={{ fontSize: 15, fontWeight: 600, color: theme.text, marginTop: 2 }}>{device.data.revenue.toFixed(2)} EGP</div>
                          </div>
                          <div>
                            <div style={{ fontSize: 11, color: theme.textSecondary, textTransform: 'uppercase' }}>{device.data.partner} Profit</div>
                            <div style={{ fontSize: 15, fontWeight: 700, color: device.profitColor, marginTop: 2 }}>{device.data.profit.toFixed(2)} EGP</div>
                          </div>
                        </>
                      ) : (
                        <div style={{ gridColumn: isMobile ? '1 / -1' : undefined }}>
                          <div style={{ fontSize: 11, color: theme.textSecondary, textTransform: 'uppercase' }}>Revenue & Profit</div>
                          <div style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            marginTop: 4,
                            padding: '3px 10px',
                            borderRadius: 980,
                            fontSize: 12,
                            fontWeight: 600,
                            background: theme.buttonSecondaryBg,
                            border: `1px solid ${theme.border}`,
                            color: theme.textSecondary
                          }}>
                            <Icons.Lock />
                            Private
                          </div>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setQuickOrder(p => ({ ...p, printer: device.key }));
                          setIsQuickAddOpen(true);
                        }}
                        style={{
                          padding: '6px 14px',
                          borderRadius: 980,
                          fontSize: 12,
                          fontWeight: 600,
                          border: `1px solid ${theme.border}`,
                          background: theme.buttonSecondaryBg,
                          color: theme.buttonSecondaryText,
                          cursor: 'pointer',
                          gridColumn: isMobile ? '1 / -1' : undefined,
                          width: isMobile ? '100%' : 'auto',
                          marginTop: isMobile ? 4 : 0
                        }}
                      >
                        + Log Job
                      </button>
                    </div>
                  </div>

                  {/* Direct Live IP Status & Progress Row */}
                  <DeviceLiveTelemetry
                    printerName={device.key}
                    printerLabel={device.title}
                    deviceConfig={printerMonitor.devices[device.key]}
                    isChecking={Boolean(printerMonitor.checkingMap[device.key])}
                    nextPollAt={printerMonitor.nextPollAtMap[device.key] || null}
                    cloudStatus={printerMonitor.cloudStatus}
                    bridgeOnline={Boolean(printerMonitor.bridgeOnlineMap[device.key])}
                    bridgeNotice={printerMonitor.bridgeNoticeMap[device.key] || null}
                    onCheck={printerMonitor.checkPrinter}
                    onSaveIp={printerMonitor.setPrinterIp}
                    onToggleAutoPoll={printerMonitor.setPrinterAutoPoll}
                    onClear={printerMonitor.clearPrinterIp}
                    theme={theme}
                    isAppleDark={isAppleDark}
                    isMobile={isMobile}
                  />
                </div>
                );
              })}

              {/* Total Fleet Odometer */}
              <div style={{
                background: theme.surface,
                borderRadius: 12,
                border: `1px solid ${theme.border}`,
                padding: isMobile ? '14px 16px' : '16px 24px',
                display: 'flex',
                flexDirection: isMobile ? 'column' : 'row',
                justifyContent: 'space-between',
                alignItems: isMobile ? 'flex-start' : 'center',
                gap: 8,
                fontSize: 13,
                color: theme.textSecondary,
                flexWrap: 'wrap'
              }}>
                <div>
                  Total combined fleet operating hours logged: <strong style={{ color: theme.text }}>{fleetData.totalFleetHours} hours</strong>
                  {' · '}
                  Total extruded: <strong style={{ color: theme.text }}>{fleetData.abdalla.grams + fleetData.mazen.grams} g</strong>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <Icons.Lock />
                  <span>Financials private per partner account</span>
                </div>
              </div>
            </div>
          )}

          {/* ───────────────────────────────────────────────────────── */}
          {/* VIEW: FINANCE & PRODUCTION GOALS */}
          {/* ───────────────────────────────────────────────────────── */}
          {activeNav === 'partners' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Card 1: Apple Production Target & Interactive Goal Setter */}
              <div style={{
                background: theme.surface,
                borderRadius: 14,
                border: `1px solid ${theme.border}`,
                padding: isMobile ? 18 : 24,
                display: 'flex',
                flexDirection: 'column',
                gap: 20
              }}>
                {/* Header row with headline and interactive goal input */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: isMobile ? 'stretch' : 'flex-start',
                  flexDirection: isMobile ? 'column' : 'row',
                  gap: 16
                }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <span style={{
                        fontSize: 11,
                        fontWeight: 600,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        color: theme.textSecondary
                      }}>
                        Weekly Filament Target
                      </span>
                      <span style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: 980,
                        background: weeklyAnalytics.isGoalMet ? 'rgba(48, 209, 88, 0.15)' : 'rgba(41, 151, 255, 0.12)',
                        color: weeklyAnalytics.isGoalMet ? theme.statusGreen : theme.accent
                      }}>
                        {weeklyAnalytics.isGoalMet
                          ? `Goal Met (+${Math.round(weeklyAnalytics.thisWeekGrams - weeklyAnalytics.goal)}g)`
                          : `${weeklyAnalytics.percentAchieved}% of Target`}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <span style={{
                        fontSize: isMobile ? 30 : 38,
                        fontWeight: 700,
                        color: theme.text,
                        letterSpacing: '-0.02em',
                        fontVariantNumeric: 'tabular-nums'
                      }}>
                        {weeklyAnalytics.thisWeekGrams}
                      </span>
                      <span style={{ fontSize: 18, color: theme.textSecondary, fontWeight: 500 }}>
                        / {weeklyAnalytics.goal} g
                      </span>
                    </div>

                    <div style={{ fontSize: 13, color: theme.textSecondary, marginTop: 4 }}>
                      {weeklyAnalytics.isGoalMet
                        ? 'Target achieved for this week. Excellent output!'
                        : `${weeklyAnalytics.remainingGrams} g remaining to hit this week's goal`}
                    </div>
                  </div>

                  {/* Goal Adjustment Controls */}
                  <div style={{
                    background: theme.canvas,
                    border: `1px solid ${theme.border}`,
                    borderRadius: 12,
                    padding: '12px 14px',
                    minWidth: isMobile ? '100%' : 260,
                    boxSizing: 'border-box'
                  }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 8 }}>
                      Set Weekly Target (Grams)
                    </div>

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <div style={{ position: 'relative', flex: 1 }}>
                        <input
                          type="number"
                          min="10"
                          step="50"
                          value={weeklyGoalInput}
                          onChange={e => setWeeklyGoalInput(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleUpdateWeeklyGoal(weeklyGoalInput);
                            }
                          }}
                          placeholder="500"
                          style={{
                            width: '100%',
                            padding: '7px 28px 7px 10px',
                            borderRadius: 8,
                            background: theme.surface,
                            color: theme.text,
                            border: `1px solid ${theme.border}`,
                            fontSize: 13,
                            fontWeight: 600,
                            boxSizing: 'border-box'
                          }}
                        />
                        <span style={{
                          position: 'absolute',
                          right: 8,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          fontSize: 11,
                          color: theme.textSecondary,
                          pointerEvents: 'none',
                          fontWeight: 600
                        }}>
                          g
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleUpdateWeeklyGoal(weeklyGoalInput)}
                        style={{
                          padding: '7px 14px',
                          borderRadius: 980,
                          background: theme.buttonPrimaryBg,
                          color: theme.buttonPrimaryText,
                          border: 'none',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          transition: 'opacity 0.15s ease'
                        }}
                      >
                        Save Target
                      </button>
                    </div>

                    {/* Presets */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginTop: 10 }}>
                      <span style={{ fontSize: 10, color: theme.textMuted, fontWeight: 500, marginRight: 2 }}>Presets:</span>
                      {[250, 500, 750, 1000, 1500].map(val => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => handleUpdateWeeklyGoal(val)}
                          style={{
                            padding: '2px 8px',
                            borderRadius: 980,
                            fontSize: 10,
                            fontWeight: 600,
                            border: `1px solid ${weeklyAnalytics.goal === val ? theme.accent : theme.borderSubtle}`,
                            background: weeklyAnalytics.goal === val ? theme.accent : theme.surface,
                            color: weeklyAnalytics.goal === val ? '#ffffff' : theme.textSecondary,
                            cursor: 'pointer',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          {val}g
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Apple Multi-segment Progress Bar */}
                <div>
                  <div style={{
                    height: 12,
                    borderRadius: 999,
                    background: isAppleDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
                    overflow: 'hidden',
                    display: 'flex',
                    position: 'relative'
                  }}>
                    {/* Abdalla portion */}
                    <div
                      title={`Partner Abdalla: ${weeklyAnalytics.thisWeekAbdallaGrams}g`}
                      style={{
                        width: `${weeklyAnalytics.goal > 0 ? Math.min(100, (weeklyAnalytics.thisWeekAbdallaGrams / weeklyAnalytics.goal) * 100) : 0}%`,
                        background: '#2997ff',
                        transition: 'width 0.4s ease'
                      }}
                    />
                    {/* Mazen portion */}
                    <div
                      title={`Partner Mazen: ${weeklyAnalytics.thisWeekMazenGrams}g`}
                      style={{
                        width: `${weeklyAnalytics.goal > 0 ? Math.min(100 - (weeklyAnalytics.thisWeekAbdallaGrams / weeklyAnalytics.goal) * 100, (weeklyAnalytics.thisWeekMazenGrams / weeklyAnalytics.goal) * 100) : 0}%`,
                        background: '#af52de',
                        transition: 'width 0.4s ease'
                      }}
                    />
                    {/* Other unassigned */}
                    {weeklyAnalytics.thisWeekOtherGrams > 0 && (
                      <div
                        title={`Unassigned: ${weeklyAnalytics.thisWeekOtherGrams}g`}
                        style={{
                          width: `${weeklyAnalytics.goal > 0 ? Math.min(100 - ((weeklyAnalytics.thisWeekAbdallaGrams + weeklyAnalytics.thisWeekMazenGrams) / weeklyAnalytics.goal) * 100, (weeklyAnalytics.thisWeekOtherGrams / weeklyAnalytics.goal) * 100) : 0}%`,
                          background: theme.statusOrange,
                          transition: 'width 0.4s ease'
                        }}
                      />
                    )}
                  </div>

                  {/* Legend below bar */}
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12,
                    marginTop: 10,
                    fontSize: 12,
                    color: theme.textSecondary
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#2997ff', display: 'inline-block' }} />
                        <span>Partner Abdalla: <strong style={{ color: theme.text }}>{weeklyAnalytics.thisWeekAbdallaGrams} g</strong></span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#af52de', display: 'inline-block' }} />
                        <span>Partner Mazen: <strong style={{ color: theme.text }}>{weeklyAnalytics.thisWeekMazenGrams} g</strong></span>
                      </div>
                      {weeklyAnalytics.thisWeekOtherGrams > 0 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: theme.statusOrange, display: 'inline-block' }} />
                          <span>Other: <strong style={{ color: theme.text }}>{weeklyAnalytics.thisWeekOtherGrams} g</strong></span>
                        </div>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: theme.textMuted }}>
                      Current Week: {weeklyAnalytics.weekRangeFormatted} · By completion date
                    </div>
                  </div>
                </div>

                {/* Daily Production Activity (Mon - Sun) */}
                <div style={{
                  paddingTop: 16,
                  borderTop: `1px solid ${theme.borderSubtle}`
                }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 12 }}>
                    Daily Production Breakdown
                  </div>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(7, 1fr)',
                    gap: 8,
                    alignItems: 'end',
                    height: 90
                  }}>
                    {weeklyAnalytics.dailyBreakdown.map((item, idx) => {
                      const maxDailyRef = Math.max(100, ...weeklyAnalytics.dailyBreakdown.map(d => d.totalGrams));
                      const barHeightPct = Math.min(100, Math.round((item.totalGrams / maxDailyRef) * 65));
                      const abdallaSharePct = item.totalGrams > 0 ? (item.abdallaGrams / item.totalGrams) * 100 : 0;
                      const mazenSharePct = item.totalGrams > 0 ? (item.mazenGrams / item.totalGrams) * 100 : 0;

                      return (
                        <div key={idx} style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          height: '100%',
                          justifyContent: 'flex-end',
                          gap: 5
                        }}>
                          <span style={{
                            fontSize: 10,
                            fontWeight: 600,
                            color: item.totalGrams > 0 ? theme.text : theme.textMuted
                          }}>
                            {item.totalGrams > 0 ? `${Math.round(item.totalGrams)}g` : '-'}
                          </span>

                          <div style={{
                            width: '100%',
                            maxWidth: 32,
                            height: 50,
                            borderRadius: 6,
                            background: isAppleDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.03)',
                            display: 'flex',
                            flexDirection: 'column-reverse',
                            overflow: 'hidden',
                            border: item.isToday ? `1px solid ${theme.accent}` : 'none'
                          }}>
                            {item.totalGrams > 0 ? (
                              <div style={{
                                height: `${Math.max(14, barHeightPct)}%`,
                                width: '100%',
                                display: 'flex',
                                flexDirection: 'column-reverse',
                                borderRadius: 4,
                                overflow: 'hidden'
                              }}>
                                <div style={{ height: `${abdallaSharePct}%`, width: '100%', background: '#2997ff' }} />
                                <div style={{ height: `${mazenSharePct}%`, width: '100%', background: '#af52de' }} />
                              </div>
                            ) : null}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                            <span style={{
                              fontSize: 11,
                              fontWeight: item.isToday ? 700 : 500,
                              color: item.isToday ? theme.accent : theme.textSecondary
                            }}>
                              {item.day}
                            </span>
                            {item.isToday && (
                              <span style={{ width: 4, height: 4, borderRadius: '50%', background: theme.accent, display: 'inline-block' }} />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ───────────────────────────────────────────────────────── */}
          {/* VIEW: SETTINGS (PRICING & CMS) */}
          {/* ───────────────────────────────────────────────────────── */}
          {activeNav === 'settings' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Website Content & Homepage Copy (CMS) */}
              <form onSubmit={handleSaveCMS} style={{
                background: theme.surface,
                borderRadius: 12,
                border: `1px solid ${theme.border}`,
                padding: 24,
                display: 'flex',
                flexDirection: 'column',
                gap: 16
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 600, color: theme.text }}>
                      Website Content & Homepage Copy (CMS)
                    </div>
                    <div style={{ fontSize: 12, color: theme.textSecondary }}>
                      Edit headers, hero copy, and the "Why Print With Us?" section live on the website.
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingCMS}
                    style={{
                      padding: '8px 18px',
                      borderRadius: 980,
                      background: theme.buttonPrimaryBg,
                      color: theme.buttonPrimaryText,
                      fontWeight: 600,
                      fontSize: 12,
                      border: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    {savingCMS ? 'Saving...' : 'Save Website Content'}
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 6 }}>
                      Why Us Section Title
                    </label>
                    <input
                      type="text"
                      value={cmsData.why_title}
                      onChange={e => setCmsData({ ...cmsData, why_title: e.target.value })}
                      placeholder="e.g. Why Print With Us?"
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 6 }}>
                      WhatsApp Contact Number
                    </label>
                    <input
                      type="text"
                      value={cmsData.whatsapp_number}
                      onChange={e => setCmsData({ ...cmsData, whatsapp_number: e.target.value })}
                      placeholder="e.g. 01012345678"
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                    />
                  </div>

                  <div>
                    <label htmlFor="cms-student-rate" style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 6 }}>
                      Student Rate (EGP/gram)
                    </label>
                    <MathNumberInput
                      id="cms-student-rate"
                      name="price_per_gram"
                      precision={3}
                      value={cmsData.price_per_gram}
                      onValueChange={val => setCmsData({ ...cmsData, price_per_gram: val })}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                    />
                    <div style={{ fontSize: 11, color: theme.textTertiary, marginTop: 4 }}>
                      Headline rate displayed on the homepage (independent from individual filament prices).
                    </div>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 6 }}>
                    "Why Print With Us?" Paragraph Text
                  </label>
                  <textarea
                    rows={4}
                    value={cmsData.why_text}
                    onChange={e => setCmsData({ ...cmsData, why_text: e.target.value })}
                    placeholder="Describe your student workshop, speed, precision, and available materials..."
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13, lineHeight: 1.5, fontFamily: 'inherit' }}
                  />
                  <div style={{ fontSize: 11, color: theme.textTertiary, marginTop: 4 }}>
                    Clean copy only — raw comments are automatically stripped.
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 6 }}>
                      Hero Headline
                    </label>
                    <input
                      type="text"
                      value={cmsData.hero_title}
                      onChange={e => setCmsData({ ...cmsData, hero_title: e.target.value })}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 6 }}>
                      Hero Subtitle Description
                    </label>
                    <textarea
                      rows={2}
                      value={cmsData.hero_subtitle}
                      onChange={e => setCmsData({ ...cmsData, hero_subtitle: e.target.value })}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 12, lineHeight: 1.4, fontFamily: 'inherit' }}
                    />
                  </div>
                </div>
              </form>

              <form onSubmit={handleSaveFinancials} style={{
                background: theme.surface,
                borderRadius: 12,
                border: `1px solid ${theme.border}`,
                padding: 24,
                display: 'flex',
                flexDirection: 'column',
                gap: 20
              }}>
                <div style={{ fontSize: 16, fontWeight: 600, color: theme.text }}>
                  Dynamic Pricing Configuration
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
                  <div>
                    <label htmlFor="pricing-micro-threshold" style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 6 }}>
                      Micro-Order Threshold (Grams)
                    </label>
                    <MathNumberInput
                      id="pricing-micro-threshold"
                      name="micro_order_weight_threshold"
                      precision={2}
                      value={pricingSettings.micro_order_weight_threshold ?? 17}
                      onValueChange={val => {
                        markPricingDirty();
                        setPricingSettings({ ...pricingSettings, micro_order_weight_threshold: val ?? 17 });
                      }}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                    />
                    <div style={{ fontSize: 11, color: theme.textTertiary, marginTop: 4 }}>
                      Orders below this weight activate the flat price.
                    </div>
                  </div>

                  <div>
                    <label htmlFor="pricing-micro-flat" style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 6 }}>
                      Micro-Order Flat Price (EGP)
                    </label>
                    <MathNumberInput
                      id="pricing-micro-flat"
                      name="micro_order_flat_price"
                      precision={2}
                      value={pricingSettings.micro_order_flat_price ?? 50}
                      onValueChange={val => {
                        markPricingDirty();
                        const nextFlat = val ?? 50;
                        setPricingSettings({ ...pricingSettings, micro_order_flat_price: nextFlat, pickup_minimum: nextFlat });
                      }}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                    />
                    <div style={{ fontSize: 11, color: theme.textTertiary, marginTop: 4 }}>
                      Fixed flat minimum applied for prints under the threshold.
                    </div>
                  </div>

                  <div>
                    <label htmlFor="pricing-shipping-min" style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 6 }}>
                      Shipping Minimum (EGP)
                    </label>
                    <MathNumberInput
                      id="pricing-shipping-min"
                      name="shipping_minimum"
                      precision={2}
                      value={pricingSettings.shipping_minimum}
                      onValueChange={val => {
                        markPricingDirty();
                        setPricingSettings({ ...pricingSettings, shipping_minimum: val });
                      }}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                    />
                    <div style={{ fontSize: 11, color: theme.textTertiary, marginTop: 4 }}>
                      Minimum subtotal for Nationwide Shipping quotes in Quick Add &amp; Recalculate.
                    </div>
                  </div>
                </div>


                {/* Shipping Zones & Fees (Global Across Entire Website) */}
                <div style={{ marginTop: 8, paddingTop: 18, borderTop: `1px solid ${theme.borderSubtle}` }}>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: theme.text }}>Delivery Zones &amp; Fees</div>
                    <div style={{ fontSize: 11.5, color: theme.textSecondary, marginTop: 2 }}>
                      Changes apply live across the Ready-Made Store, Shopping Cart, and Custom 3D Print checkout. Campus Pickup is always free.
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {Object.values(normalizeShippingZones(pricingSettings.shipping_zones)).map((zone) => (
                      <div
                        key={zone.key}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: isMobile ? '1fr 90px auto' : 'minmax(180px, 1fr) 140px auto',
                          gap: 10,
                          alignItems: 'center',
                          padding: '8px 12px',
                          borderRadius: 8,
                          background: theme.canvas,
                          border: `1px solid ${theme.border}`
                        }}
                      >
                        <input
                          type="text"
                          aria-label={`${zone.key} zone name`}
                          value={zone.name}
                          onChange={(e) => {
                            markPricingDirty();
                            const cur = normalizeShippingZones(pricingSettings.shipping_zones);
                            setPricingSettings({
                              ...pricingSettings,
                              shipping_zones: {
                                ...cur,
                                [zone.key]: { ...cur[zone.key], name: e.target.value }
                              }
                            });
                          }}
                          style={{
                            width: '100%',
                            padding: '6px 8px',
                            borderRadius: 6,
                            background: theme.surface,
                            color: theme.text,
                            border: `1px solid ${theme.border}`,
                            fontSize: 12.5
                          }}
                        />
                        <MathNumberInput
                          aria-label={`${zone.name} fee EGP`}
                          precision={0}
                          suffix="EGP"
                          value={zone.cost}
                          onValueChange={(val) => {
                            markPricingDirty();
                            const cur = normalizeShippingZones(pricingSettings.shipping_zones);
                            setPricingSettings({
                              ...pricingSettings,
                              shipping_zones: {
                                ...cur,
                                [zone.key]: { ...cur[zone.key], cost: Math.max(0, Number(val) || 0) }
                              }
                            });
                          }}
                          style={{
                            width: '100%',
                            padding: '6px 36px 6px 8px',
                            borderRadius: 6,
                            background: theme.surface,
                            color: theme.text,
                            border: `1px solid ${theme.border}`,
                            fontSize: 12.5,
                            fontWeight: 600
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            markPricingDirty();
                            const cur = normalizeShippingZones(pricingSettings.shipping_zones);
                            setPricingSettings({
                              ...pricingSettings,
                              shipping_zones: {
                                ...cur,
                                [zone.key]: { ...cur[zone.key], enabled: zone.enabled === false }
                              }
                            });
                          }}
                          style={{
                            padding: '5px 11px',
                            borderRadius: 980,
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: 'pointer',
                            border: zone.enabled !== false ? '1px solid rgba(52, 199, 89, 0.35)' : `1px solid ${theme.border}`,
                            background: zone.enabled !== false ? 'rgba(52, 199, 89, 0.14)' : theme.surface,
                            color: zone.enabled !== false ? theme.statusGreen : theme.textSecondary
                          }}
                        >
                          {zone.enabled !== false ? 'Active' : 'Hidden'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Materials Table */}
                <div style={{ marginTop: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: theme.text }}>Workshop Filaments & Rates</div>
                        {isPricingDirty && (
                          <span style={{
                            padding: '2px 8px',
                            borderRadius: 980,
                            fontSize: 10.5,
                            fontWeight: 600,
                            background: 'rgba(255, 149, 0, 0.14)',
                            color: theme.statusOrange,
                            border: '1px solid rgba(255, 149, 0, 0.35)'
                          }}>
                            Unsaved changes
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: theme.textSecondary }}>Adds, deletes, stock toggles, and edits save automatically on Enter/blur or via Save Filament Prices.</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        aria-expanded={isAddFilamentOpen}
                        onClick={() => setIsAddFilamentOpen(!isAddFilamentOpen)}
                        style={{
                          padding: '5px 12px',
                          borderRadius: 980,
                          fontSize: 12,
                          fontWeight: 600,
                          background: theme.buttonSecondaryBg,
                          color: theme.buttonSecondaryText,
                          border: `1px solid ${theme.border}`,
                          cursor: 'pointer'
                        }}
                      >
                        {isAddFilamentOpen ? 'Cancel' : '+ Add Filament'}
                      </button>
                      <button
                        type="button"
                        disabled={savingSettings}
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => {
                          if (document.activeElement && typeof document.activeElement.blur === 'function') {
                            // Commit any focused MathNumberInput without firing a second overlapping save
                            if (document.activeElement.tagName === 'INPUT') {
                              document.activeElement.blur();
                              return;
                            }
                          }
                          handleSaveFinancials(null);
                        }}
                        style={{
                          padding: '6px 14px',
                          borderRadius: 980,
                          fontSize: 12,
                          fontWeight: 600,
                          background: theme.buttonPrimaryBg,
                          color: theme.buttonPrimaryText,
                          border: 'none',
                          cursor: 'pointer'
                        }}
                      >
                        {savingSettings ? 'Saving...' : 'Save Filament Prices'}
                      </button>
                    </div>
                  </div>

                  {isAddFilamentOpen && (
                    <div style={{
                      background: theme.canvas,
                      border: `1px solid ${theme.border}`,
                      borderRadius: 8,
                      padding: 12,
                      marginBottom: 12,
                      display: 'flex',
                      gap: 10,
                      flexWrap: 'wrap',
                      alignItems: 'flex-end'
                    }}>
                      <div style={{ flex: 1, minWidth: 120 }}>
                        <label htmlFor="new-filament-name" style={{ display: 'block', fontSize: 10, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                          Filament Name
                        </label>
                        <input
                          id="new-filament-name"
                          name="new_filament_name"
                          type="text"
                          placeholder="e.g. ASA, Silk Gold"
                          value={newFilament.name}
                          onChange={e => setNewFilament({ ...newFilament, name: e.target.value })}
                          onKeyDown={e => {
                            if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
                              e.preventDefault();
                              handleAddFilament();
                            }
                          }}
                          style={{ width: '100%', padding: '6px 10px', borderRadius: 6, background: theme.surface, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 12 }}
                        />
                      </div>

                      <div style={{ width: 110 }}>
                        <label htmlFor="new-filament-rate" style={{ display: 'block', fontSize: 10, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                          Selling (EGP/g)
                        </label>
                        <MathNumberInput
                          id="new-filament-rate"
                          name="new_filament_rate"
                          precision={3}
                          min={0.01}
                          commitOnEnter={true}
                          value={newFilament.selling_rate}
                          onValueChange={val => setNewFilament({ ...newFilament, selling_rate: val })}
                          style={{ width: '100%', padding: '6px 10px', borderRadius: 6, background: theme.surface, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 12 }}
                        />
                      </div>

                      <div style={{ width: 110 }}>
                        <label htmlFor="new-filament-cost" style={{ display: 'block', fontSize: 10, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                          Cost (EGP/g)
                        </label>
                        <MathNumberInput
                          id="new-filament-cost"
                          name="new_filament_cost"
                          precision={3}
                          min={0}
                          commitOnEnter={true}
                          value={newFilament.cost}
                          onValueChange={val => setNewFilament({ ...newFilament, cost: val })}
                          style={{ width: '100%', padding: '6px 10px', borderRadius: 6, background: theme.surface, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 12 }}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={handleAddFilament}
                        style={{
                          padding: '6px 14px',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          background: theme.buttonPrimaryBg,
                          color: theme.buttonPrimaryText,
                          border: 'none',
                          cursor: 'pointer'
                        }}
                      >
                        Add
                      </button>
                    </div>
                  )}

                  <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%' }}>
                    <table style={{ width: '100%', minWidth: 540, borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ borderBottom: `1px solid ${theme.border}`, color: theme.textSecondary }}>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Filament Name</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Selling Rate (EGP/g)</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Cost (EGP/g)</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Availability</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(materials).map(([key, data]) => {
                        const isInStock = data.in_stock !== false;
                        return (
                          <tr key={key} style={{ borderBottom: `1px solid ${theme.borderSubtle}` }}>
                            <td style={{ padding: '8px 10px' }}>
                              <input
                                type="text"
                                aria-label={`Filament name for ${data.name || key}`}
                                value={data.name ?? ''}
                                onChange={e => {
                                  const nextName = e.target.value;
                                  markPricingDirty();
                                  setMaterials(prev => ({ ...prev, [key]: { ...(prev[key] || data), name: nextName } }));
                                }}
                                onKeyDown={e => {
                                  if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
                                    e.preventDefault();
                                    e.currentTarget.blur();
                                  }
                                }}
                                onBlur={e => {
                                  const rawVal = e.target.value;
                                  const cleanName = sanitizeFilamentName(rawVal);
                                  const prevSavedName = savedMaterialsRef.current?.[key]?.name || key;
                                  const currentMap = materialsRef.current || {};

                                  if (!cleanName) {
                                    setMaterials(prev => ({ ...prev, [key]: { ...(prev[key] || data), name: prevSavedName } }));
                                    addToast('Filament name cannot be empty', 'error');
                                    return;
                                  }

                                  const newKey = makeFilamentKey(cleanName);
                                  const collides = Object.entries(currentMap).some(
                                    ([otherKey, other]) =>
                                      otherKey !== key &&
                                      (otherKey === newKey || (other?.name && other.name.trim().toLowerCase() === cleanName.toLowerCase()))
                                  );
                                  if (collides) {
                                    setMaterials(prev => ({ ...prev, [key]: { ...(prev[key] || data), name: prevSavedName } }));
                                    addToast('A filament with this key or name already exists', 'error');
                                    return;
                                  }

                                  if (cleanName !== prevSavedName || newKey !== key || rawVal !== cleanName) {
                                    const rebuilt = {};
                                    Object.entries(currentMap).forEach(([k, v]) => {
                                      if (k === key) {
                                        rebuilt[newKey] = { ...v, name: cleanName };
                                      } else {
                                        rebuilt[k] = v;
                                      }
                                    });
                                    setMaterials(rebuilt);
                                    if (cleanName !== prevSavedName || newKey !== key) {
                                      handleSaveFinancials(null, rebuilt, {
                                        toastMessage: `Renamed filament to "${cleanName}"`
                                      });
                                    }
                                  }
                                }}
                                style={{ width: 140, padding: '4px 8px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 12 }}
                              />
                            </td>
                            <td style={{ padding: '8px 10px' }}>
                              <MathNumberInput
                                aria-label={`Selling rate for ${data.name || key}`}
                                precision={3}
                                min={0.01}
                                commitOnEnter={true}
                                revertOnInvalid={true}
                                showPreviewBadge={false}
                                value={data.selling_rate}
                                onInvalid={msg => addToast(msg || 'Selling rate must be greater than 0', 'error')}
                                onValueChange={val => {
                                  markPricingDirty();
                                  setMaterials(prev => ({ ...prev, [key]: { ...(prev[key] || data), selling_rate: val } }));
                                }}
                                onCommit={val => {
                                  const numVal = Number(val);
                                  if (!Number.isFinite(numVal) || numVal <= 0) {
                                    const prevSaved = Number(savedMaterialsRef.current?.[key]?.selling_rate) || 3.5;
                                    setMaterials(prev => ({ ...prev, [key]: { ...(prev[key] || data), selling_rate: prevSaved } }));
                                    addToast('Selling rate must be greater than 0', 'error');
                                    return;
                                  }
                                  const prevSaved = Number(savedMaterialsRef.current?.[key]?.selling_rate);
                                  if (numVal !== prevSaved) {
                                    const latest = materialsRef.current || {};
                                    const updated = { ...latest, [key]: { ...(latest[key] || data), selling_rate: numVal } };
                                    handleSaveFinancials(null, updated);
                                  }
                                }}
                                style={{ width: 90, padding: '4px 8px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 12 }}
                              />
                            </td>
                            <td style={{ padding: '8px 10px' }}>
                              <MathNumberInput
                                aria-label={`Cost for ${data.name || key}`}
                                precision={3}
                                min={0}
                                commitOnEnter={true}
                                revertOnInvalid={true}
                                showPreviewBadge={false}
                                value={data.cost}
                                onInvalid={msg => addToast(msg || 'Cost must be 0 or greater', 'error')}
                                onValueChange={val => {
                                  markPricingDirty();
                                  setMaterials(prev => ({ ...prev, [key]: { ...(prev[key] || data), cost: val } }));
                                }}
                                onCommit={val => {
                                  const numVal = Number(val);
                                  const prevSaved = Number(savedMaterialsRef.current?.[key]?.cost);
                                  if (Number.isFinite(numVal) && numVal >= 0 && numVal !== prevSaved) {
                                    const latest = materialsRef.current || {};
                                    const updated = { ...latest, [key]: { ...(latest[key] || data), cost: numVal } };
                                    handleSaveFinancials(null, updated);
                                  }
                                }}
                                style={{ width: 90, padding: '4px 8px', borderRadius: 6, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 12 }}
                              />
                            </td>
                            <td style={{ padding: '8px 10px' }}>
                              <button
                                type="button"
                                onClick={() => handleToggleFilamentStock(key)}
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: 980,
                                  fontSize: 11,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  border: isInStock ? '1px solid rgba(52, 199, 89, 0.3)' : '1px solid rgba(255, 149, 0, 0.3)',
                                  background: isInStock ? 'rgba(52, 199, 89, 0.1)' : 'rgba(255, 149, 0, 0.1)',
                                  color: isInStock ? theme.statusGreen : theme.statusOrange
                                }}
                              >
                                {isInStock ? 'In Stock' : 'Restocking Soon'}
                              </button>
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                              <button
                                type="button"
                                onClick={() => handleDeleteFilament(key, data.name || key)}
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: 980,
                                  fontSize: 11,
                                  fontWeight: 500,
                                  cursor: 'pointer',
                                  border: '1px solid rgba(255, 59, 48, 0.2)',
                                  background: 'rgba(255, 59, 48, 0.08)',
                                  color: theme.statusRed
                                }}
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    </table>
                  </div>
                </div>

                {/* Filament Colors Catalog */}
                <div style={{ marginTop: 24, paddingTop: 16, borderTop: `1px solid ${theme.borderSubtle}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: theme.text }}>Filament Colors Catalog</div>
                      <div style={{ fontSize: 11, color: theme.textSecondary }}>Color swatches displayed to customers during ordering.</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAddColorOpen(!isAddColorOpen)}
                      style={{
                        padding: '5px 12px',
                        borderRadius: 980,
                        fontSize: 12,
                        fontWeight: 600,
                        background: theme.buttonSecondaryBg,
                        color: theme.buttonSecondaryText,
                        border: `1px solid ${theme.border}`,
                        cursor: 'pointer'
                      }}
                    >
                      {isAddColorOpen ? 'Cancel' : '+ Add Color'}
                    </button>
                  </div>

                  {isAddColorOpen && (
                    <div style={{
                      background: theme.canvas,
                      border: `1px solid ${theme.border}`,
                      borderRadius: 8,
                      padding: 12,
                      marginBottom: 12,
                      display: 'flex',
                      gap: 10,
                      alignItems: 'center'
                    }}>
                      <input
                        type="text"
                        placeholder="Color name (e.g. Sky Blue, Emerald Green, Silk Gold, Black)"
                        value={newColorInput}
                        onChange={e => setNewColorInput(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), handleAddColor())}
                        style={{ flex: 1, padding: '7px 10px', borderRadius: 6, background: theme.surface, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                      />
                      <button
                        type="button"
                        onClick={handleAddColor}
                        style={{
                          padding: '7px 16px',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          background: theme.buttonPrimaryBg,
                          color: theme.buttonPrimaryText,
                          border: 'none',
                          cursor: 'pointer'
                        }}
                      >
                        Add
                      </button>
                    </div>
                  )}

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {colorsList.map(c => {
                      const hex = getColorHex(c);
                      return (
                        <div
                          key={c}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '6px 12px',
                            borderRadius: 980,
                            background: theme.canvas,
                            border: `1px solid ${theme.border}`,
                            fontSize: 12,
                            color: theme.text
                          }}
                        >
                          <span style={{
                            width: 12,
                            height: 12,
                            borderRadius: '50%',
                            background: hex,
                            border: '1px solid rgba(255,255,255,0.3)',
                            display: 'inline-block'
                          }} />
                          <span style={{ fontWeight: 500 }}>{c}</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteColor(c)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: theme.textTertiary,
                              cursor: 'pointer',
                              fontSize: 14,
                              padding: '0 2px',
                              lineHeight: 1
                            }}
                            title={`Remove ${c}`}
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 16 }}>
                  <button
                    type="submit"
                    disabled={savingSettings}
                    style={{
                      padding: '8px 20px',
                      borderRadius: 980,
                      background: theme.buttonPrimaryBg,
                      color: theme.buttonPrimaryText,
                      fontWeight: 600,
                      fontSize: 13,
                      border: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    {savingSettings ? 'Saving...' : 'Save Parameters'}
                  </button>
                </div>
              </form>

              {/* Notification Testing */}
              <div style={{
                background: theme.surface,
                borderRadius: 12,
                border: `1px solid ${theme.border}`,
                padding: 20
              }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: theme.text, marginBottom: 4 }}>Alert Testing</div>
                <div style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 12 }}>Verify instant dispatch notification triggers.</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    onClick={handleTestTelegram}
                    disabled={isTestingTelegram}
                    style={{ padding: '6px 14px', borderRadius: 980, background: theme.buttonSecondaryBg, color: theme.text, fontSize: 12, fontWeight: 500, border: `1px solid ${theme.border}`, cursor: 'pointer' }}
                  >
                    {isTestingTelegram ? 'Testing...' : 'Test Telegram Alert'}
                  </button>
                  <button
                    onClick={handleTestDiscord}
                    disabled={isTestingDiscord}
                    style={{ padding: '6px 14px', borderRadius: 980, background: theme.buttonSecondaryBg, color: theme.text, fontSize: 12, fontWeight: 500, border: `1px solid ${theme.border}`, cursor: 'pointer' }}
                  >
                    {isTestingDiscord ? 'Testing...' : 'Test Discord Alert'}
                  </button>
                  <button
                    onClick={handleTestEmail}
                    disabled={isTestingEmail}
                    style={{ padding: '6px 14px', borderRadius: 980, background: theme.buttonSecondaryBg, color: theme.text, fontSize: 12, fontWeight: 500, border: `1px solid ${theme.border}`, cursor: 'pointer' }}
                  >
                    {isTestingEmail ? 'Testing...' : 'Test Email Alert'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEmailPreviewModal(true)}
                    style={{
                      padding: '6px 14px',
                      borderRadius: 980,
                      background: 'rgba(255, 128, 0, 0.1)',
                      color: '#FF8000',
                      fontSize: 12,
                      fontWeight: 600,
                      border: '1px solid rgba(255, 128, 0, 0.3)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6
                    }}
                  >
                    Preview Order Emails
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ───────────────────────────────────────────────────────── */}
        </div>

        {/* ───────────────────────────────────────────────────────────── */}
        {/* 3. APPLE INSPECTOR SHEET (DRAWER ON MOBILE, STICKY ON DESKTOP) */}
        {/* ───────────────────────────────────────────────────────────── */}
        {(() => {
          if (!selectedOrder || activeNav !== 'orders') return null;
          const selectedQuality = getOrderQuality(selectedOrder);

          const inspectorContent = (
            <>
              <div style={{ padding: isMobile ? '16px 18px' : 24 }}>
                {/* Close Button & Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      {selectedOrder.tracking_code || `#${String(selectedOrder.id).slice(0, 8)}`}
                    </div>
                    <h2 style={{ fontSize: 20, fontWeight: 700, margin: '4px 0 0', color: theme.text, letterSpacing: '-0.02em' }}>
                      {selectedOrder.ordername || 'Custom 3D Print'}
                    </h2>
                    <div style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
                      Client: {selectedOrder.name || 'Anonymous'} · {selectedOrder.phone}
                    </div>
                  </div>
                  <button
                    onClick={() => setSelectedOrder(null)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: theme.textSecondary,
                      cursor: 'pointer',
                      fontSize: 22,
                      lineHeight: 1,
                      padding: '0 4px'
                    }}
                  >
                    &times;
                  </button>
                </div>

                {/* Apple Action Pills Row */}
                <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
                  <button
                    onClick={() => handleOpenEditModal(selectedOrder)}
                    style={{
                      padding: '7px 14px',
                      borderRadius: 980,
                      fontSize: 12,
                      fontWeight: 600,
                      border: `1px solid ${theme.border}`,
                      background: theme.buttonSecondaryBg,
                      color: theme.buttonSecondaryText,
                      cursor: 'pointer'
                    }}
                  >
                    Edit Details
                  </button>

                  <button
                    onClick={() => handleRecalculateOrderPrice(selectedOrder)}
                    style={{
                      flex: 1,
                      padding: '7px 12px',
                      borderRadius: 980,
                      fontSize: 12,
                      fontWeight: 600,
                      border: `1px solid ${theme.border}`,
                      background: theme.buttonSecondaryBg,
                      color: theme.buttonSecondaryText,
                      cursor: 'pointer'
                    }}
                  >
                    Recalculate Price
                  </button>

                  <button
                    onClick={() => handleDeleteOrder(selectedOrder.id)}
                    style={{
                      padding: '7px 16px',
                      borderRadius: 980,
                      fontSize: 12,
                      fontWeight: 600,
                      border: `1px solid rgba(255, 59, 48, 0.2)`,
                      background: 'rgba(255, 59, 48, 0.06)',
                      color: theme.statusRed,
                      cursor: 'pointer'
                    }}
                  >
                    Delete
                  </button>
                </div>

                {/* Apple Segmented Underline Navigation (Overview, Specs, Payment) */}
                <div style={{
                  display: 'flex',
                  borderBottom: `1px solid ${theme.border}`,
                  marginBottom: 20,
                  gap: 16
                }}>
                  {[
                    { id: 'overview', label: 'Overview' },
                    { id: 'specs', label: 'Specifications' },
                    { id: 'payment', label: 'Payment' }
                  ].map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => setInspectorTab(tab.id)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: '8px 0',
                        fontSize: 13,
                        fontWeight: inspectorTab === tab.id ? 600 : 500,
                        color: inspectorTab === tab.id ? theme.text : theme.textSecondary,
                        borderBottom: inspectorTab === tab.id ? `2px solid ${theme.text}` : '2px solid transparent',
                        cursor: 'pointer',
                        marginBottom: -1
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Tab 1: Overview */}
                {inspectorTab === 'overview' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                      <span style={{ color: theme.textSecondary }}>Production Status</span>
                      <select
                        value={String(selectedOrder.status || 'queued').toLowerCase().trim()}
                        onChange={e => handleUpdateStatus(selectedOrder.id, e.target.value)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 6,
                          background: theme.surface,
                          border: `1px solid ${theme.border}`,
                          color: theme.text,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        <option value="queued">Queued</option>
                        <option value="approved">Approved</option>
                        <option value="printing">Printing</option>
                        <option value="done">Completed</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                      <span style={{ color: theme.textSecondary }}>Assigned Device</span>
                      <select
                        value={getPrinterFromNotes(selectedOrder.notes) || 'Unassigned'}
                        onChange={e => handleAssignPrinter(selectedOrder.id, e.target.value)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 6,
                          background: theme.surface,
                          border: `1px solid ${theme.border}`,
                          color: theme.text,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        <option value="Unassigned">Unassigned</option>
                        <option value="CC Abdalla">CC Abdalla (Abdalla)</option>
                        <option value="CC Mazen">CC Mazen (Mazen)</option>
                      </select>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                      <span style={{ color: theme.textSecondary }}>Fulfillment</span>
                      <select
                        value={getDeliveryMode(selectedOrder)}
                        onChange={e => handleUpdateDeliveryMode(selectedOrder.id, e.target.value)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 6,
                          background: theme.surface,
                          border: `1px solid ${theme.border}`,
                          color: theme.text,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        <option value="pickup">Pickup</option>
                        <option value="shipping">Nationwide Shipping</option>
                      </select>
                    </div>

                    {(() => {
                      const shipInfo = getShippingDetailsFromOrder(selectedOrder);
                      const cartLines = getCartItemsFromOrder(selectedOrder);
                      const rawNotesStr = String(selectedOrder.notes || '');
                      const hasOversize = /\[OVERSIZE:yes\]/i.test(rawNotesStr);
                      const meshWarnMatch = rawNotesStr.match(/\[MESH_WARN:([^\]]+)\]/i);
                      if (shipInfo.mode !== 'shipping' && cartLines.length === 0 && !hasOversize && !meshWarnMatch) return null;
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {(hasOversize || meshWarnMatch) && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {hasOversize && (
                                <span style={{ padding: '3px 9px', borderRadius: 980, fontSize: 11, fontWeight: 700, background: 'rgba(255, 59, 48, 0.14)', border: '1px solid rgba(255, 59, 48, 0.35)', color: theme.statusRed }}>
                                  Oversize (&gt; 256mm)
                                </span>
                              )}
                              {meshWarnMatch && (
                                <span style={{ padding: '3px 9px', borderRadius: 980, fontSize: 11, fontWeight: 700, background: 'rgba(255, 159, 10, 0.14)', border: '1px solid rgba(255, 159, 10, 0.35)', color: theme.statusOrange }}>
                                  Mesh: {meshWarnMatch[1]}
                                </span>
                              )}
                            </div>
                          )}

                          {shipInfo.mode === 'shipping' && (shipInfo.zoneName || shipInfo.address || shipInfo.shippingFee > 0) && (
                            <div style={{ padding: '9px 11px', borderRadius: 8, background: theme.canvas, border: `1px solid ${theme.border}`, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                <span style={{ color: theme.textSecondary }}>
                                  Zone: <strong style={{ color: theme.text }}>{shipInfo.zoneName || shipInfo.zoneKey || 'Standard'}</strong>
                                </span>
                                {shipInfo.shippingFee > 0 && (
                                  <strong style={{ color: theme.accent }}>{shipInfo.shippingFee} EGP</strong>
                                )}
                              </div>
                              {shipInfo.address && (
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                  <span style={{ color: theme.text, lineHeight: 1.35 }}>{shipInfo.address}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(shipInfo.address).catch(() => {});
                                      addToast('Address copied', 'info');
                                    }}
                                    style={{ padding: '2px 8px', borderRadius: 980, fontSize: 11, fontWeight: 600, background: theme.buttonSecondaryBg, color: theme.text, border: `1px solid ${theme.border}`, cursor: 'pointer', flexShrink: 0 }}
                                  >
                                    Copy
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {cartLines.length > 0 && (
                            <div style={{ padding: '9px 11px', borderRadius: 8, background: theme.canvas, border: `1px solid ${theme.border}`, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 5 }}>
                              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: theme.textSecondary }}>
                                Order Items ({cartLines.length})
                              </div>
                              {cartLines.map((cl, idx) => (
                                <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                                  <span style={{ color: theme.text }}>
                                    {cl.n} &times;{cl.q}
                                    {cl.d ? <span style={{ color: theme.textSecondary }}> · {cl.d}</span> : null}
                                  </span>
                                  <strong style={{ color: theme.text, flexShrink: 0 }}>{(Number(cl.u) * Number(cl.q)).toFixed(0)} EGP</strong>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Quality Profile Badge */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                      <span style={{ color: theme.textSecondary }}>Quality Profile</span>
                      <span style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: 6,
                        background: selectedQuality.tier === 'professional'
                          ? (isAppleDark ? 'rgba(175, 82, 222, 0.2)' : 'rgba(175, 82, 222, 0.12)')
                          : selectedQuality.tier === 'economy'
                          ? (isAppleDark ? 'rgba(255, 159, 10, 0.2)' : 'rgba(255, 149, 0, 0.12)')
                          : (isAppleDark ? 'rgba(41, 151, 255, 0.2)' : 'rgba(0, 113, 227, 0.12)'),
                        color: selectedQuality.tier === 'professional' ? '#af52de' : selectedQuality.tier === 'economy' ? theme.statusOrange : theme.accent
                      }}>
                        {selectedQuality.label}
                      </span>
                    </div>

                    {(() => {
                      const orderTotalAmount = Number(selectedOrder.totalprice ?? selectedOrder.total_price ?? 0);
                      const isEditingOrderTotal = editingOrderTotalId === selectedOrder.id;
                      return (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, fontSize: 13 }}>
                          <span style={{ color: theme.textSecondary }}>Total Order Amount</span>
                          {isEditingOrderTotal ? (
                            <MathNumberInput
                              key={selectedOrder.id}
                              aria-label="Total Order Amount (EGP)"
                              value={orderTotalAmount}
                              precision={2}
                              commitOnEnter={true}
                              revertOnInvalid={true}
                              autoFocus={true}
                              suffix="EGP"
                              onInvalid={(msg) => addToast(msg, 'error')}
                              onCancel={() => setEditingOrderTotalId(null)}
                              onCommit={(nextVal) => {
                                setEditingOrderTotalId(null);
                                if (Math.abs(nextVal - orderTotalAmount) > 0.001) {
                                  handleUpdateOrderPrice(selectedOrder, nextVal);
                                }
                              }}
                              style={{
                                width: 132,
                                padding: '5px 38px 5px 10px',
                                borderRadius: 6,
                                background: theme.surface,
                                border: `1px solid ${theme.border}`,
                                color: theme.text,
                                fontSize: 14,
                                fontWeight: 700,
                                textAlign: 'right',
                                fontVariantNumeric: 'tabular-nums'
                              }}
                              suffixStyle={{ color: theme.textSecondary, fontSize: 11 }}
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingOrderTotalId(selectedOrder.id)}
                              title="Click to edit total order amount (supports math expressions)"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                background: 'none',
                                border: 'none',
                                padding: '2px 4px',
                                margin: '-2px -4px',
                                borderRadius: 6,
                                cursor: 'pointer',
                                color: theme.text,
                                fontSize: 15,
                                fontWeight: 700,
                                fontVariantNumeric: 'tabular-nums'
                              }}
                            >
                              <span>{orderTotalAmount.toFixed(2)} EGP</span>
                              <span style={{ fontSize: 11, fontWeight: 500, color: theme.accent }}>Edit</span>
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                      <span style={{ color: theme.textSecondary }}>Deposit Status</span>
                      <span style={{ color: theme.statusGreen, fontWeight: 600 }}>
                        {getOrderDeposit(selectedOrder) ? `${getOrderDeposit(selectedOrder).toFixed(2)} EGP Required` : 'Standard 50%'}
                      </span>
                    </div>

                    {(() => {
                      const customerNote = getCleanCustomerNotes(selectedOrder);
                      return (
                        <div style={{ marginTop: 4, paddingTop: 12, borderTop: `1px solid ${theme.borderSubtle}`, display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              Customer Note
                            </span>
                            {!customerNote && (
                              <span style={{ fontSize: 12, color: theme.textMuted }}>None</span>
                            )}
                          </div>
                          {customerNote && (
                            <div
                              style={{
                                padding: '10px 12px',
                                borderRadius: 10,
                                background: isAppleDark ? 'rgba(255, 159, 10, 0.1)' : 'rgba(255, 149, 0, 0.08)',
                                border: `1px solid ${isAppleDark ? 'rgba(255, 159, 10, 0.28)' : 'rgba(255, 149, 0, 0.25)'}`,
                                color: theme.text,
                                fontSize: 13,
                                lineHeight: 1.5,
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word'
                              }}
                            >
                              {customerNote}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {(() => {
                      const { files: orderFiles, downloadableFiles } = parseOrderFiles(selectedOrder.fileurl, selectedOrder.notes);
                      if (orderFiles.length === 0) return null;

                      return (
                        <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${theme.borderSubtle}`, display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              Model Files ({orderFiles.length})
                            </span>
                            {downloadableFiles.length > 1 && (
                              <button
                                type="button"
                                disabled={downloadingAllFiles}
                                onClick={() => handleDownloadAllOrderFiles(downloadableFiles)}
                                style={{
                                  padding: '4px 10px',
                                  borderRadius: 980,
                                  background: theme.accent,
                                  color: '#ffffff',
                                  border: 'none',
                                  fontSize: 11,
                                  fontWeight: 600,
                                  cursor: downloadingAllFiles ? 'wait' : 'pointer',
                                  opacity: downloadingAllFiles ? 0.7 : 1
                                }}
                              >
                                {downloadingAllFiles ? 'Downloading...' : `Download All (${downloadableFiles.length})`}
                              </button>
                            )}
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {orderFiles.map((fileEntry) => (
                              <div
                                key={`${fileEntry.index}-${fileEntry.url}`}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 8,
                                  padding: '8px 10px',
                                  borderRadius: 8,
                                  background: theme.buttonSecondaryBg,
                                  border: `1px solid ${theme.border}`
                                }}
                              >
                                <span
                                  style={{
                                    flexShrink: 0,
                                    fontSize: 10,
                                    fontWeight: 700,
                                    padding: '2px 6px',
                                    borderRadius: 5,
                                    background: isAppleDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.06)',
                                    color: fileEntry.isStorage ? theme.accent : theme.textSecondary,
                                    letterSpacing: '0.03em'
                                  }}
                                >
                                  {fileEntry.ext}
                                </span>

                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div
                                    title={fileEntry.displayName}
                                    style={{
                                      fontSize: 12,
                                      fontWeight: 600,
                                      color: theme.text,
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis'
                                    }}
                                  >
                                    {fileEntry.displayName}
                                  </div>
                                  {(fileEntry.quantity > 1 || fileEntry.weightText) && (
                                    <div style={{ fontSize: 10.5, color: theme.textSecondary, marginTop: 1 }}>
                                      {fileEntry.quantity > 1 ? `Qty x${fileEntry.quantity}` : 'Qty x1'}
                                      {fileEntry.weightText ? ` · ${fileEntry.weightText}` : ''}
                                    </div>
                                  )}
                                </div>

                                <a
                                  href={fileEntry.downloadUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  download={fileEntry.isStorage ? fileEntry.rawFileName : undefined}
                                  style={{
                                    flexShrink: 0,
                                    padding: '5px 10px',
                                    borderRadius: 6,
                                    background: theme.surface,
                                    color: theme.text,
                                    textDecoration: 'none',
                                    fontSize: 11,
                                    fontWeight: 600,
                                    border: `1px solid ${theme.border}`
                                  }}
                                >
                                  {fileEntry.isStorage ? 'Download' : 'Open'}
                                </a>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Tab 2: Specifications */}
                {inspectorTab === 'specs' && (() => {
                  const createdDate = getOrderCreatedDate(selectedOrder);
                  const completedDate = getOrderCompletedDate(selectedOrder);
                  const orderIsDone = isOrderDoneStatus(selectedOrder.status);
                  const orderIsCancelled = String(selectedOrder.status || '').toLowerCase().trim() === 'cancelled';
                  const turnaroundText = orderIsDone && createdDate && completedDate
                    ? formatTurnaroundDuration(createdDate, completedDate)
                    : null;

                  const renderBufferedTimestampEditor = (field, hasExistingDate) => (
                    <div
                      style={{
                        marginTop: 6,
                        padding: '10px',
                        borderRadius: 10,
                        background: theme.canvas,
                        border: `1px solid ${theme.border}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8
                      }}
                    >
                      <input
                        type="datetime-local"
                        aria-label={field === 'created' ? 'Edit order created date and time' : 'Edit order completed date and time'}
                        value={timestampDraft}
                        onChange={(e) => setTimestampDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
                            e.preventDefault();
                            handleSaveOrderTimestamp(selectedOrder, field);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingTimestampField(null);
                          }
                        }}
                        style={{
                          width: '100%',
                          padding: '7px 10px',
                          borderRadius: 7,
                          border: `1px solid ${theme.border}`,
                          background: theme.surface,
                          color: theme.text,
                          fontSize: 12.5,
                          fontFamily: 'inherit',
                          fontVariantNumeric: 'tabular-nums',
                          colorScheme: isAppleDark ? 'dark' : 'light',
                          boxSizing: 'border-box'
                        }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => setTimestampDraft(toLocalDateTimeInputValue(new Date()))}
                            style={{
                              padding: '4px 10px',
                              borderRadius: 980,
                              border: `1px solid ${theme.border}`,
                              background: theme.surface,
                              color: theme.textSecondary,
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            Now
                          </button>
                          {field === 'completed' && hasExistingDate && (
                            <button
                              type="button"
                              disabled={savingTimestamp}
                              onClick={() => handleSaveOrderTimestamp(selectedOrder, 'completed', null)}
                              style={{
                                padding: '4px 10px',
                                borderRadius: 980,
                                border: '1px solid rgba(255, 59, 48, 0.25)',
                                background: 'rgba(255, 59, 48, 0.08)',
                                color: theme.statusRed,
                                fontSize: 11,
                                fontWeight: 600,
                                cursor: 'pointer'
                              }}
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            disabled={savingTimestamp}
                            onClick={() => setEditingTimestampField(null)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: 980,
                              border: `1px solid ${theme.border}`,
                              background: 'transparent',
                              color: theme.textSecondary,
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingTimestamp}
                            onClick={() => handleSaveOrderTimestamp(selectedOrder, field)}
                            style={{
                              padding: '4px 12px',
                              borderRadius: 980,
                              border: 'none',
                              background: theme.accent,
                              color: '#ffffff',
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: savingTimestamp ? 'wait' : 'pointer',
                              opacity: savingTimestamp ? 0.7 : 1
                            }}
                          >
                            {savingTimestamp ? 'Saving...' : 'Save'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );

                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
                      {/* Created At Row + Buffered Inline Editor */}
                      <div style={{ borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ color: theme.textSecondary }}>Order Created</span>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <strong style={{ color: createdDate ? theme.text : theme.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                              {createdDate ? formatOrderDateTime(createdDate) : 'Not recorded'}
                            </strong>
                            {editingTimestampField !== 'created' && (
                              <button
                                type="button"
                                onClick={() => handleBeginEditTimestamp(selectedOrder, 'created')}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: '2px 4px',
                                  margin: '-2px -4px',
                                  color: theme.accent,
                                  fontSize: 11,
                                  fontWeight: 600,
                                  cursor: 'pointer'
                                }}
                              >
                                Edit
                              </button>
                            )}
                          </div>
                        </div>
                        {editingTimestampField === 'created' && renderBufferedTimestampEditor('created', Boolean(createdDate))}
                      </div>

                      {/* Completed At Row + Buffered Inline Editor */}
                      <div style={{ borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ color: theme.textSecondary }}>Order Completed</span>
                          {orderIsDone ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                              <strong style={{ color: completedDate ? theme.statusGreen : theme.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                                {completedDate ? formatOrderDateTime(completedDate) : 'Not recorded'}
                              </strong>
                              {editingTimestampField !== 'completed' && (
                                <button
                                  type="button"
                                  onClick={() => handleBeginEditTimestamp(selectedOrder, 'completed')}
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    padding: '2px 4px',
                                    margin: '-2px -4px',
                                    color: theme.accent,
                                    fontSize: 11,
                                    fontWeight: 600,
                                    cursor: 'pointer'
                                  }}
                                >
                                  {completedDate ? 'Edit' : 'Set Date'}
                                </button>
                              )}
                            </div>
                          ) : (
                            <strong style={{ color: orderIsCancelled ? theme.statusRed : theme.textMuted }}>
                              {orderIsCancelled ? 'Cancelled' : 'In Progress'}
                            </strong>
                          )}
                        </div>
                        {orderIsDone && editingTimestampField === 'completed' && renderBufferedTimestampEditor('completed', Boolean(completedDate))}
                      </div>

                      {/* Turnaround Duration Row (shown when completed with both dates) */}
                      {turnaroundText && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                          <span style={{ color: theme.textSecondary }}>Turnaround Time</span>
                          <strong style={{ color: theme.text, fontVariantNumeric: 'tabular-nums' }}>{turnaroundText}</strong>
                        </div>
                      )}

                      <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                        <span style={{ color: theme.textSecondary }}>Material</span>
                        <strong style={{ color: theme.text }}>{selectedOrder.material || 'PLA'}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                        <span style={{ color: theme.textSecondary }}>Filament Weight</span>
                        <strong style={{ color: theme.text }}>{selectedOrder.weightgrams || 0} grams</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                        <span style={{ color: theme.textSecondary }}>Estimated Print Time</span>
                        <strong style={{ color: theme.text }}>~{getOrderPrintHours(selectedOrder).toFixed(1)} hours</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                        <span style={{ color: theme.textSecondary }}>Color Choice</span>
                        <strong style={{ color: theme.text }}>{selectedOrder.color || 'White'}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                        <span style={{ color: theme.textSecondary }}>Fulfillment Mode</span>
                        <strong style={{ color: theme.text }}>{formatDeliveryMode(getDeliveryMode(selectedOrder))}</strong>
                      </div>
                      {/* Quality Settings Detailed Breakdown */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                        <span style={{ color: theme.textSecondary }}>Quality Preset</span>
                        <strong style={{
                          color: selectedQuality.tier === 'professional' ? '#af52de' : selectedQuality.tier === 'economy' ? theme.statusOrange : theme.accent,
                          textTransform: 'capitalize'
                        }}>
                          {selectedQuality.label}
                        </strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                        <span style={{ color: theme.textSecondary }}>Layer Height</span>
                        <strong style={{ color: theme.text }}>{selectedQuality.layerHeight.toFixed(2)} mm</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                        <span style={{ color: theme.textSecondary }}>Infill Density</span>
                        <strong style={{ color: theme.text }}>{selectedQuality.infill}%</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: theme.textSecondary }}>Supports Generation</span>
                        <strong style={{ color: selectedQuality.supports ? theme.statusGreen : theme.textSecondary }}>
                          {selectedQuality.supports ? 'Enabled (Active)' : 'Disabled (None)'}
                        </strong>
                      </div>

                      {/* Admin-Only Internal Note & Photo Notes Section */}
                      <OrderPhotoNotesSection
                        key={selectedOrder.id}
                        orderId={selectedOrder.id}
                        isPersisted={isPersistedOrderId(selectedOrder.id)}
                        supabase={supabase}
                        theme={theme}
                        isAppleDark={isAppleDark}
                        addToast={addToast}
                      />
                    </div>
                  );
                })()}

                {/* Tab 3: Payment */}
                {inspectorTab === 'payment' && (() => {
                  const paymentInfo = getOrderPaymentInfo(selectedOrder);
                  const totalPrice = Number(selectedOrder.totalprice || 0);
                  const depositReq = getOrderDeposit(selectedOrder) || Math.ceil(totalPrice * 0.5);
                  const paidAmount = paymentInfo.status === 'paid'
                    ? totalPrice
                    : paymentInfo.status === 'partial'
                    ? (paymentInfo.paidAmount > 0 ? paymentInfo.paidAmount : depositReq)
                    : 0;
                  const remainingDue = Math.max(0, totalPrice - paidAmount);

                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontSize: 13 }}>
                      <div>
                        <div style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 8
                        }}>
                          <span style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: theme.textSecondary,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em'
                          }}>
                            Payment Status
                          </span>
                          <span style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 980,
                            background: paymentInfo.status === 'paid'
                              ? (isAppleDark ? 'rgba(48, 209, 88, 0.15)' : 'rgba(52, 199, 89, 0.12)')
                              : paymentInfo.status === 'partial'
                              ? (isAppleDark ? 'rgba(255, 159, 10, 0.15)' : 'rgba(255, 149, 0, 0.12)')
                              : (isAppleDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)'),
                            color: paymentInfo.status === 'paid'
                              ? theme.statusGreen
                              : paymentInfo.status === 'partial'
                              ? theme.statusOrange
                              : theme.textSecondary,
                            textTransform: 'uppercase',
                            letterSpacing: '0.03em'
                          }}>
                            {paymentInfo.status === 'paid' ? 'Paid' : paymentInfo.status === 'partial' ? 'Partially Paid' : 'Unpaid'}
                          </span>
                        </div>

                        <div style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr 1fr',
                          gap: 3,
                          background: isAppleDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)',
                          padding: 3,
                          borderRadius: 9,
                          border: `1px solid ${theme.borderSubtle}`
                        }}>
                          {[
                            { id: 'unpaid', label: 'Unpaid', dot: theme.textSecondary },
                            { id: 'partial', label: 'Partially Paid', dot: theme.statusOrange },
                            { id: 'paid', label: 'Paid', dot: theme.statusGreen }
                          ].map(segment => {
                            const isActive = paymentInfo.status === segment.id;
                            return (
                              <button
                                key={segment.id}
                                type="button"
                                onClick={() => handleUpdatePaymentStatus(selectedOrder.id, segment.id)}
                                style={{
                                  padding: '7px 4px',
                                  borderRadius: 7,
                                  border: 'none',
                                  fontSize: 11.5,
                                  fontWeight: isActive ? 600 : 500,
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 5,
                                  transition: 'all 0.15s ease',
                                  background: isActive ? theme.surface : 'transparent',
                                  color: isActive ? theme.text : theme.textSecondary,
                                  boxShadow: isActive
                                    ? (isAppleDark ? '0 1px 3px rgba(0,0,0,0.5)' : '0 1px 3px rgba(0,0,0,0.1), 0 1px 2px rgba(0,0,0,0.06)')
                                    : 'none',
                                  outline: 'none',
                                  userSelect: 'none'
                                }}
                              >
                                <span style={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: '50%',
                                  background: segment.dot,
                                  flexShrink: 0
                                }} />
                                <span>{segment.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Financial Snapshot */}
                      <div style={{
                        background: isAppleDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.02)',
                        borderRadius: 10,
                        border: `1px solid ${theme.borderSubtle}`,
                        padding: '14px 16px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                          <span style={{ color: theme.textSecondary }}>Total Customer Price</span>
                          <strong style={{ color: theme.text }}>{totalPrice.toFixed(2)} EGP</strong>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                          <span style={{ color: theme.textSecondary }}>50% Deposit Due</span>
                          <strong style={{ color: theme.text }}>{depositReq.toFixed(2)} EGP</strong>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${theme.borderSubtle}`, paddingBottom: 8 }}>
                          <span style={{ color: theme.textSecondary }}>Collected Amount</span>
                          <strong style={{ color: paidAmount > 0 ? theme.statusGreen : theme.textSecondary }}>
                            {paidAmount.toFixed(2)} EGP
                          </strong>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 2 }}>
                          <span style={{ color: theme.textSecondary }}>Remaining on Collection</span>
                          <strong style={{
                            color: remainingDue > 0 ? (paymentInfo.status === 'partial' ? theme.statusOrange : theme.text) : theme.statusGreen,
                            fontSize: 14
                          }}>
                            {remainingDue.toFixed(2)} EGP
                          </strong>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Bottom Sheet Actions */}
              <div style={{
                padding: '14px 20px',
                borderTop: `1px solid ${theme.border}`,
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 8
              }}>
                <button
                  onClick={() => setSelectedOrder(null)}
                  style={{
                    padding: '6px 16px',
                    borderRadius: 980,
                    fontSize: 12,
                    fontWeight: 500,
                    background: 'transparent',
                    color: theme.textSecondary,
                    border: `1px solid ${theme.border}`,
                    cursor: 'pointer'
                  }}
                >
                  Close
                </button>
              </div>
            </>
          );

          if (isMobile) {
            return (
              <div
                style={{
                  position: 'fixed',
                  inset: 0,
                  background: 'rgba(0, 0, 0, 0.55)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                  zIndex: 1000,
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center'
                }}
                onClick={() => setSelectedOrder(null)}
              >
                <aside
                  onClick={e => e.stopPropagation()}
                  style={{
                    width: '100%',
                    maxHeight: '88vh',
                    background: theme.inspectorBg,
                    borderTopLeftRadius: 20,
                    borderTopRightRadius: 20,
                    borderTop: `1px solid ${theme.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    overflowY: 'auto',
                    WebkitOverflowScrolling: 'touch',
                    boxShadow: '0 -10px 40px rgba(0,0,0,0.5)',
                    paddingBottom: 'env(safe-area-inset-bottom, 12px)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 10 }}>
                    <div style={{ width: 40, height: 4, borderRadius: 2, background: theme.border }} />
                  </div>
                  {inspectorContent}
                </aside>
              </div>
            );
          }

          return (
            <aside style={{
              width: 380,
              background: theme.inspectorBg,
              borderLeft: `1px solid ${theme.border}`,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              position: 'sticky',
              top: 52,
              height: 'calc(100vh - 52px)',
              overflowY: 'auto',
              zIndex: 60
            }}>
              {inspectorContent}
            </aside>
          );
        })()}
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* MODAL: EDIT ORDER DETAILS */}
      {/* ───────────────────────────────────────────────────────────── */}
      {isEditModalOpen && editingOrderData && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.55)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 210,
          padding: isMobile ? 12 : 20
        }}>
          <form
            onSubmit={handleSaveOrderEdit}
            style={{
              background: theme.surface,
              border: `1px solid ${theme.border}`,
              borderRadius: 16,
              padding: isMobile ? '20px 16px' : 28,
              maxWidth: 480,
              maxHeight: '90vh',
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              boxShadow: '0 20px 40px rgba(0,0,0,0.3)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: 17, fontWeight: 700, color: theme.text }}>Edit Order Details</div>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                style={{ background: 'none', border: 'none', color: theme.textSecondary, cursor: 'pointer', fontSize: 22, lineHeight: 1 }}
              >
                &times;
              </button>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                Job / Item Title
              </label>
              <input
                type="text"
                required
                value={editingOrderData.ordername}
                onChange={e => setEditingOrderData({ ...editingOrderData, ordername: e.target.value })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Client Name
                </label>
                <input
                  type="text"
                  value={editingOrderData.name}
                  onChange={e => setEditingOrderData({ ...editingOrderData, name: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Phone
                </label>
                <input
                  type="text"
                  value={editingOrderData.phone}
                  onChange={e => setEditingOrderData({ ...editingOrderData, phone: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Assigned Hardware
                </label>
                <select
                  value={editingOrderData.printer || 'Unassigned'}
                  onChange={e => setEditingOrderData({ ...editingOrderData, printer: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                >
                  <option value="Unassigned">Unassigned</option>
                  <option value="CC Abdalla">CC Abdalla (Abdalla)</option>
                  <option value="CC Mazen">CC Mazen (Mazen)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Material
                </label>
                <select
                  value={editingOrderData.material}
                  onChange={e => setEditingOrderData({ ...editingOrderData, material: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                >
                  {Object.entries(materials).map(([k, d]) => (
                    <option key={k} value={d.name || k}>{d.name || k}</option>
                  ))}
                  {editingOrderData.material && !Object.entries(materials).some(([k, d]) => (d?.name || k) === editingOrderData.material) && (
                    <option value={editingOrderData.material}>{editingOrderData.material} (Archived / Custom)</option>
                  )}
                </select>
              </div>
            </div>

            {/* Quality Preset & Supports */}
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Quality Tier Preset
                </label>
                <select
                  value={editingOrderData.tier || 'standard'}
                  onChange={e => {
                    const newTier = e.target.value;
                    let lh = 0.20;
                    let inf = 20;
                    if (newTier === 'economy') { lh = 0.28; inf = 15; }
                    else if (newTier === 'professional') { lh = 0.12; inf = 25; }
                    setEditingOrderData({
                      ...editingOrderData,
                      tier: newTier,
                      layerHeight: lh,
                      infill: inf
                    });
                  }}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                >
                  <option value="economy">Economy (Draft 0.28mm)</option>
                  <option value="standard">Standard (0.20mm)</option>
                  <option value="professional">Professional (Fine 0.12mm)</option>
                  <option value="custom">Custom Settings</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Supports Generation
                </label>
                <select
                  value={editingOrderData.supports !== false ? 'yes' : 'no'}
                  onChange={e => setEditingOrderData({ ...editingOrderData, supports: e.target.value === 'yes' })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                >
                  <option value="yes">Enabled (Generate Supports)</option>
                  <option value="no">Disabled (No Supports)</option>
                </select>
              </div>
            </div>

            {/* Layer Height & Infill Density */}
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Layer Height (mm)
                </label>
                <input
                  type="number"
                  step="0.02"
                  value={editingOrderData.layerHeight || 0.20}
                  onChange={e => setEditingOrderData({ ...editingOrderData, layerHeight: parseFloat(e.target.value) || 0.20, tier: 'custom' })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Infill Density (%)
                </label>
                <input
                  type="number"
                  step="5"
                  value={editingOrderData.infill || 20}
                  onChange={e => setEditingOrderData({ ...editingOrderData, infill: parseInt(e.target.value, 10) || 20, tier: 'custom' })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Weight (grams)
                </label>
                <MathNumberInput
                  precision={2}
                  value={editingOrderData.weightgrams}
                  onValueChange={val => {
                    setEditModalErrors(prev => ({ ...prev, weightgrams: '' }));
                    setEditingOrderData({ ...editingOrderData, weightgrams: val });
                  }}
                  onInvalid={msg => setEditModalErrors(prev => ({ ...prev, weightgrams: msg }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                />
                {editModalErrors.weightgrams && (
                  <div style={{ fontSize: 11, color: '#ff3b30', marginTop: 4 }}>{editModalErrors.weightgrams}</div>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Print Time (hrs)
                </label>
                <MathNumberInput
                  precision={2}
                  value={editingOrderData.printhours}
                  onValueChange={val => {
                    setEditModalErrors(prev => ({ ...prev, printhours: '' }));
                    setEditingOrderData({ ...editingOrderData, printhours: val });
                  }}
                  onInvalid={msg => setEditModalErrors(prev => ({ ...prev, printhours: msg }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                />
                {editModalErrors.printhours && (
                  <div style={{ fontSize: 11, color: '#ff3b30', marginTop: 4 }}>{editModalErrors.printhours}</div>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Total Price (EGP)
                </label>
                <MathNumberInput
                  precision={2}
                  value={editingOrderData.totalprice}
                  onValueChange={val => {
                    setEditModalErrors(prev => ({ ...prev, totalprice: '' }));
                    setEditingOrderData({ ...editingOrderData, totalprice: val });
                  }}
                  onInvalid={msg => setEditModalErrors(prev => ({ ...prev, totalprice: msg }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                />
                {editModalErrors.totalprice && (
                  <div style={{ fontSize: 11, color: '#ff3b30', marginTop: 4 }}>{editModalErrors.totalprice}</div>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Fulfillment
                </label>
                <select
                  value={editingOrderData.delivery_mode}
                  onChange={e => setEditingOrderData({ ...editingOrderData, delivery_mode: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                >
                  <option value="pickup">Pickup</option>
                  <option value="shipping">Nationwide Shipping</option>
                </select>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                Customer Note
              </label>
              <textarea
                rows={3}
                placeholder="Customer tolerances, fit notes, pickup instructions..."
                value={editingOrderData.customerNotes || ''}
                onChange={e => setEditingOrderData({ ...editingOrderData, customerNotes: e.target.value })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13, resize: 'vertical', fontFamily: 'inherit' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                style={{
                  padding: '7px 16px',
                  borderRadius: 980,
                  fontSize: 12,
                  fontWeight: 500,
                  border: `1px solid ${theme.border}`,
                  background: 'transparent',
                  color: theme.textSecondary,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                style={{
                  padding: '7px 18px',
                  borderRadius: 980,
                  fontSize: 12,
                  fontWeight: 600,
                  border: 'none',
                  background: theme.buttonPrimaryBg,
                  color: theme.buttonPrimaryText,
                  cursor: 'pointer'
                }}
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* 4. MODAL: APPLE QUICK ADD ORDER (LOG OFFLINE/WALK-IN ORDER) */}
      {/* ───────────────────────────────────────────────────────────── */}
      {isQuickAddOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.55)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 200,
          padding: isMobile ? 12 : 20
        }}>
          <form
            onSubmit={handleCreateQuickOrder}
            style={{
              background: theme.surface,
              border: `1px solid ${theme.border}`,
              borderRadius: 16,
              padding: isMobile ? '20px 16px' : 28,
              maxWidth: 480,
              maxHeight: '90vh',
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              boxShadow: '0 20px 40px rgba(0,0,0,0.3)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: 17, fontWeight: 700, color: theme.text }}>New Print Order</div>
              <button
                type="button"
                onClick={() => setIsQuickAddOpen(false)}
                style={{ background: 'none', border: 'none', color: theme.textSecondary, cursor: 'pointer', fontSize: 22, lineHeight: 1 }}
              >
                &times;
              </button>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                Part or Job Title *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Robot Bracket / Mazen Personal"
                value={quickOrder.orderName}
                onChange={e => setQuickOrder({ ...quickOrder, orderName: e.target.value })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Quality Profile
                </label>
                <select
                  value={quickOrder.tier || 'standard'}
                  onChange={e => setQuickOrder({ ...quickOrder, tier: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                >
                  <option value="economy">Economy (Draft 0.28mm)</option>
                  <option value="standard">Standard (0.20mm)</option>
                  <option value="professional">Professional (Fine 0.12mm)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Assigned Hardware
                </label>
                <select
                  value={quickOrder.printer}
                  onChange={e => setQuickOrder({ ...quickOrder, printer: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                >
                  <option value="CC Abdalla">CC Abdalla (Abdalla)</option>
                  <option value="CC Mazen">CC Mazen (Mazen)</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Material
                </label>
                <select
                  value={quickOrder.material}
                  onChange={e => setQuickOrder({ ...quickOrder, material: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                >
                  {Object.entries(materials).map(([k, d]) => (
                    <option key={k} value={d.name || k}>{d.name || k}</option>
                  ))}
                  {quickOrder.material && !Object.values(materials).some(m => m && m.name && m.name.toLowerCase() === String(quickOrder.material).toLowerCase()) && (
                    <option value={quickOrder.material}>{quickOrder.material}</option>
                  )}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Weight (grams)
                </label>
                <MathNumberInput
                  precision={2}
                  value={quickOrder.weightGrams}
                  onValueChange={val => {
                    setQuickOrderErrors(prev => ({ ...prev, weightGrams: '' }));
                    setQuickOrder({ ...quickOrder, weightGrams: val });
                  }}
                  onInvalid={msg => setQuickOrderErrors(prev => ({ ...prev, weightGrams: msg }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                />
                {quickOrderErrors.weightGrams && (
                  <div style={{ fontSize: 11, color: '#ff3b30', marginTop: 4 }}>{quickOrderErrors.weightGrams}</div>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Print Time (hrs)
                </label>
                <MathNumberInput
                  precision={2}
                  value={quickOrder.printHours}
                  onValueChange={val => {
                    setQuickOrderErrors(prev => ({ ...prev, printHours: '' }));
                    setQuickOrder({ ...quickOrder, printHours: val });
                  }}
                  onInvalid={msg => setQuickOrderErrors(prev => ({ ...prev, printHours: msg }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                />
                {quickOrderErrors.printHours && (
                  <div style={{ fontSize: 11, color: '#ff3b30', marginTop: 4 }}>{quickOrderErrors.printHours}</div>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                  Custom Price (Leave empty for dynamic)
                </label>
                <MathNumberInput
                  allowEmpty
                  emptyValue=""
                  precision={2}
                  placeholder="Auto-calculated (e.g. 600 / 2)"
                  value={quickOrder.customPrice}
                  onValueChange={val => {
                    setQuickOrderErrors(prev => ({ ...prev, customPrice: '' }));
                    setQuickOrder({ ...quickOrder, customPrice: val === '' ? '' : String(val) });
                  }}
                  onInvalid={msg => setQuickOrderErrors(prev => ({ ...prev, customPrice: msg }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
                />
                {quickOrderErrors.customPrice && (
                  <div style={{ fontSize: 11, color: '#ff3b30', marginTop: 4 }}>{quickOrderErrors.customPrice}</div>
                )}
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                Fulfillment
              </label>
              <select
                value={normalizeDeliveryMode(quickOrder.deliveryMode)}
                onChange={e => setQuickOrder({ ...quickOrder, deliveryMode: e.target.value })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13 }}
              >
                <option value="pickup">Pickup</option>
                <option value="shipping">Nationwide Shipping</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 4 }}>
                Customer / Job Note (Optional)
              </label>
              <textarea
                rows={2}
                placeholder="Tolerances, special instructions, or pickup note..."
                value={quickOrder.notes || ''}
                onChange={e => setQuickOrder({ ...quickOrder, notes: e.target.value })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: theme.canvas, color: theme.text, border: `1px solid ${theme.border}`, fontSize: 13, resize: 'vertical', fontFamily: 'inherit' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              <button
                type="button"
                onClick={() => setIsQuickAddOpen(false)}
                style={{
                  padding: '7px 16px',
                  borderRadius: 980,
                  fontSize: 12,
                  fontWeight: 500,
                  border: `1px solid ${theme.border}`,
                  background: 'transparent',
                  color: theme.textSecondary,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={creatingQuickOrder}
                style={{
                  padding: '7px 18px',
                  borderRadius: 980,
                  fontSize: 12,
                  fontWeight: 600,
                  border: 'none',
                  background: theme.buttonPrimaryBg,
                  color: theme.buttonPrimaryText,
                  cursor: creatingQuickOrder ? 'wait' : 'pointer',
                  opacity: creatingQuickOrder ? 0.7 : 1
                }}
              >
                {creatingQuickOrder ? 'Creating...' : 'Create Order'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* 5. MODAL: REVIEW-STYLE ORDER EMAIL PREVIEW */}
      {/* ───────────────────────────────────────────────────────────── */}
      {showEmailPreviewModal && (() => {
        const previewIsShipping = emailPreviewDeliveryMode === 'shipping';
        const previewThemes = {
          queued: {
            badge: 'QUEUED',
            accentColor: '#FF8000',
            accentLight: '#FFB347',
            bannerBg: '#26180B',
            pillText: '#FFFFFF',
            subtitle: 'SUBMITTED FOR WORKSHOP REVIEW',
            title: 'Order Received & Queued',
            desc: 'Thank you for manufacturing with Etba3ly! We have logged your 3D model and print specifications in our review queue. You will receive an approval email once our team confirms your print slot.',
            cta: 'Track Live Order',
            stepIdx: 0,
            isCancelled: false
          },
          approved: {
            badge: 'APPROVED',
            accentColor: '#06B6D4',
            accentLight: '#22D3EE',
            bannerBg: '#0E242B',
            pillText: '#041317',
            subtitle: 'WORKSHOP REVIEW COMPLETE - CONFIRMED',
            title: 'Order Approved for Production',
            desc: 'Great news! Our workshop team has reviewed your 3D model, verified the slicing parameters and final quote, and approved your order. It is now locked in for the next available Elegoo Centauri Carbon build slot.',
            cta: 'Track Approved Order',
            stepIdx: 1,
            isCancelled: false
          },
          printing: {
            badge: 'PRINTING',
            accentColor: '#3B82F6',
            accentLight: '#60A5FA',
            bannerBg: '#101D35',
            pillText: '#FFFFFF',
            subtitle: 'ACTIVE ON CENTAURI CARBON (CC ABDALLA)',
            title: 'Printing In Progress',
            desc: 'Your 3D design is currently on the build plate! Bed leveling, extrusion flow, and layer bonding are calibrated for dimensional precision. We will notify you immediately once printing finishes and passes inspection.',
            cta: 'Watch Live Progress',
            stepIdx: 2,
            isCancelled: false
          },
          done: {
            badge: 'COMPLETED',
            accentColor: '#34C759',
            accentLight: '#4ADE80',
            bannerBg: '#0E261A',
            pillText: '#051A0E',
            subtitle: previewIsShipping
              ? 'INSPECTED & PACKAGED - PREPARING FOR DISPATCH'
              : 'INSPECTED & PACKAGED - READY FOR COLLECTION',
            title: previewIsShipping ? 'Print Completed & Ready to Ship' : 'Print Completed & Ready',
            desc: previewIsShipping
              ? 'Your 3D print has completed manufacturing, supports have been removed, and the part passed post-print quality control. Your order is being packaged for nationwide shipping and we will share courier details once dispatched.'
              : 'Your 3D print has completed manufacturing, supports have been removed, and the part passed post-print quality control. Your order is ready for pickup — please bring your tracking code.',
            cta: previewIsShipping ? 'View Shipping Details' : 'View Pickup Details',
            stepIdx: 3,
            isCancelled: false
          },
          cancelled: {
            badge: 'CANCELLED',
            accentColor: '#EF4444',
            accentLight: '#F87171',
            bannerBg: '#2B1216',
            pillText: '#FFFFFF',
            subtitle: 'ORDER CLOSED - REMOVED FROM QUEUE',
            title: 'Order Cancelled',
            desc: 'This 3D print order has been cancelled and removed from the production queue. No print job is active and no payment is due. If you need to modify your model file or place a revised order, reply to this email or message us on WhatsApp.',
            cta: 'View Order Record',
            stepIdx: -1,
            isCancelled: true
          }
        };
        const st = previewThemes[emailPreviewStatus] || previewThemes.queued;
        const stepItems = ['Queued', 'Approved', 'Printing', 'Completed'];

        return (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.72)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 220,
          padding: isMobile ? 12 : 24
        }}>
          <div style={{
            background: theme.surface,
            border: `1px solid ${theme.border}`,
            borderRadius: 16,
            maxWidth: 700,
            width: '100%',
            maxHeight: '92vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.5)'
          }}>
            {/* Modal Header */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              padding: '14px 20px',
              borderBottom: `1px solid ${theme.border}`,
              background: theme.surface
            }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: theme.text }}>
                  Review-Style Order Email Preview
                </div>
                <div style={{ fontSize: 11, color: theme.textSecondary }}>
                  Matches OrderFlow Review Page • High-Visibility State Banner
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  background: theme.canvas,
                  borderRadius: 980,
                  padding: 2,
                  border: `1px solid ${theme.border}`
                }}>
                  {[
                    { id: 'queued', label: 'Queued', color: '#FF8000' },
                    { id: 'approved', label: 'Approved', color: '#06B6D4' },
                    { id: 'printing', label: 'Printing', color: '#3B82F6' },
                    { id: 'done', label: 'Completed', color: '#34C759' },
                    { id: 'cancelled', label: 'Cancelled', color: '#EF4444' }
                  ].map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setEmailPreviewStatus(tab.id)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 980,
                        border: 'none',
                        background: emailPreviewStatus === tab.id ? (isAppleDark ? '#2C2C2E' : '#FFFFFF') : 'transparent',
                        color: emailPreviewStatus === tab.id ? tab.color : theme.textSecondary,
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                        boxShadow: emailPreviewStatus === tab.id ? '0 1px 3px rgba(0,0,0,0.12)' : 'none'
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div style={{
                  display: 'flex',
                  background: theme.canvas,
                  borderRadius: 980,
                  padding: 2,
                  border: `1px solid ${theme.border}`
                }}>
                  {[
                    { id: 'shipping', label: 'Shipping' },
                    { id: 'pickup', label: 'Pickup' }
                  ].map(modeTab => (
                    <button
                      key={modeTab.id}
                      type="button"
                      onClick={() => setEmailPreviewDeliveryMode(modeTab.id)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 980,
                        border: 'none',
                        background: emailPreviewDeliveryMode === modeTab.id ? (isAppleDark ? '#2C2C2E' : '#FFFFFF') : 'transparent',
                        color: emailPreviewDeliveryMode === modeTab.id ? theme.text : theme.textSecondary,
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                        boxShadow: emailPreviewDeliveryMode === modeTab.id ? '0 1px 3px rgba(0,0,0,0.12)' : 'none'
                      }}
                    >
                      {modeTab.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowEmailPreviewModal(false)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 980,
                    border: `1px solid ${theme.border}`,
                    background: 'transparent',
                    color: theme.textSecondary,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer'
                  }}
                >
                  Done
                </button>
              </div>
            </div>

            {/* Modal Body: Dark Liquid Glass Review Card */}
            <div style={{
              flex: 1,
              overflowY: 'auto',
              padding: isMobile ? 12 : 24,
              background: '#0A0A0F'
            }}>
              <div style={{
                maxWidth: 600,
                margin: '0 auto',
                background: '#161922',
                border: '1px solid #2A2F3D',
                borderRadius: 16,
                overflow: 'hidden',
                boxShadow: '0 16px 40px rgba(0, 0, 0, 0.45)',
                fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif',
                color: '#F0F0F5'
              }}>
                {/* Top State Color Bar */}
                <div style={{ height: 5, background: st.accentColor }} />

                {/* Header */}
                <div style={{ padding: '20px 24px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 900, letterSpacing: '-0.02em', color: '#F0F0F5' }}>
                      ETBA3LY<span style={{ color: '#FF8000' }}>.STORE</span>
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: '#AEAEB2', marginTop: 2 }}>
                      Centurai Print OS · Precision 3D Printing
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 12.5, color: '#AEAEB2' }}>Order <strong style={{ color: '#F0F0F5', fontFamily: 'monospace' }}>#JP-TEST99</strong></div>
                    <div style={{ fontSize: 11.5, color: '#7E828E', marginTop: 2 }}>{new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
                  </div>
                </div>

                {/* State Hero Banner */}
                <div style={{ padding: '0 24px 16px' }}>
                  <div style={{
                    background: st.bannerBg,
                    border: `2px solid ${st.accentColor}`,
                    borderRadius: 12,
                    padding: '18px 20px'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '6px 14px',
                        borderRadius: 8,
                        background: st.accentColor,
                        color: st.pillText,
                        fontSize: 12,
                        fontWeight: 900,
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em'
                      }}>
                        STATE: {st.badge}
                      </span>
                      <span style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        color: st.accentLight,
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em'
                      }}>
                        {st.subtitle}
                      </span>
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#FFFFFF', letterSpacing: '-0.02em', marginBottom: 8 }}>
                      {st.title}
                    </div>
                    <div style={{ fontSize: 13, lineHeight: 1.6, color: '#CBD5E1' }}>
                      {st.desc}
                    </div>
                  </div>
                </div>

                {/* 4-Stage Stepper */}
                <div style={{ padding: '0 24px 18px' }}>
                  {st.isCancelled ? (
                    <div style={{
                      background: '#261418',
                      border: '1px solid #EF4444',
                      borderRadius: 10,
                      padding: '12px 16px',
                      textAlign: 'center',
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: '#FCA5A5'
                    }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '3px 10px',
                        borderRadius: 6,
                        background: '#EF4444',
                        color: '#FFFFFF',
                        fontSize: 10,
                        fontWeight: 800,
                        letterSpacing: '0.08em',
                        marginRight: 8
                      }}>
                        CANCELLED
                      </span>
                      Production Stopped &bull; Removed From Queue
                    </div>
                  ) : (
                    <div style={{
                      background: '#1E222E',
                      border: '1px solid #2C3140',
                      borderRadius: 12,
                      padding: '14px 12px',
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between'
                    }}>
                      {stepItems.map((label, idx) => {
                        const isCompleted = emailPreviewStatus === 'done' || idx < st.stepIdx;
                        const isCurrent = emailPreviewStatus !== 'done' && idx === st.stepIdx;
                        return (
                          <React.Fragment key={label}>
                            {idx > 0 && (
                              <div style={{
                                height: 2,
                                flex: 1,
                                marginTop: 11,
                                background: idx <= st.stepIdx ? (emailPreviewStatus === 'done' ? '#34C759' : st.accentColor) : '#2E3446'
                              }} />
                            )}
                            <div style={{ textAlign: 'center', width: 76 }}>
                              <div style={{
                                width: 24,
                                height: 24,
                                lineHeight: '22px',
                                borderRadius: '50%',
                                background: isCurrent ? st.accentColor : isCompleted ? '#34C759' : '#161922',
                                border: isCurrent ? `2px solid ${st.accentLight}` : isCompleted ? '1.5px solid #34C759' : '1.5px solid #3C4254',
                                color: isCurrent ? st.pillText : isCompleted ? '#051A0E' : '#6E6E73',
                                fontSize: 11,
                                fontWeight: 800,
                                margin: '0 auto 4px'
                              }}>
                                {idx + 1}
                              </div>
                              <div style={{ fontSize: 11, fontWeight: isCurrent ? 800 : isCompleted ? 700 : 500, color: isCurrent ? st.accentLight : isCompleted ? '#F0F0F5' : '#6E6E73' }}>
                                {label}
                              </div>
                              {isCurrent && (
                                <div style={{ fontSize: 9, fontWeight: 800, color: st.accentLight, letterSpacing: '0.06em', marginTop: 2 }}>
                                  CURRENT
                                </div>
                              )}
                            </div>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Parts & Quantities */}
                <div style={{ padding: '0 24px 16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 10 }}>
                    <div>
                      <div style={{ fontSize: 15.5, fontWeight: 800, color: '#F0F0F5' }}>Parts &amp; Quantities</div>
                      <div style={{ fontSize: 12, color: '#AEAEB2', marginTop: 2 }}>1 item, 1 total piece</div>
                    </div>
                    <span style={{ padding: '4px 10px', borderRadius: 8, background: '#1E222E', border: '1px solid #2C3140', fontSize: 11, fontWeight: 700, color: '#AEAEB2', textTransform: 'uppercase' }}>
                      Order Review
                    </span>
                  </div>
                  <div style={{
                    background: '#1E222E',
                    border: '1px solid #2C3140',
                    borderRadius: 10,
                    padding: '11px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12
                  }}>
                    <div style={{ width: 36, height: 36, lineHeight: '36px', textAlign: 'center', background: '#252A38', border: '1px solid #353B4D', borderRadius: 8, color: '#FF8000', fontSize: 11, fontWeight: 800, fontFamily: 'monospace' }}>
                      3D
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#F0F0F5' }}>Centurai Calibration Cube (20mm)</div>
                      <div style={{ fontSize: 12, color: '#AEAEB2', marginTop: 2 }}>45.0 g total</div>
                    </div>
                    <span style={{ padding: '4px 10px', borderRadius: 8, background: '#2B303E', border: '1px solid #3C4254', color: '#F0F0F5', fontSize: 12.5, fontWeight: 800 }}>
                      &times;1
                    </span>
                  </div>
                </div>

                {/* Two Columns: Print Settings & Contact Details */}
                <div style={{ padding: '0 24px 16px', display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
                  <div style={{ background: '#1E222E', border: '1px solid #2C3140', borderRadius: 12, padding: 14 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: '#F0F0F5', marginBottom: 10 }}>Print Settings</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12.5 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#AEAEB2' }}>Material</span>
                        <strong style={{ color: '#F0F0F5' }}>PLA</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#AEAEB2' }}>Color</span>
                        <strong style={{ color: '#F0F0F5', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#FF8000', border: '1px solid rgba(255,255,255,0.4)' }} />
                          McLaren Orange
                        </strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#AEAEB2' }}>Quality</span>
                        <strong style={{ color: '#F0F0F5' }}>Standard</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#AEAEB2' }}>Fulfillment</span>
                        <strong style={{ color: '#F0F0F5' }}>{previewIsShipping ? 'Nationwide Shipping' : 'Pickup'}</strong>
                      </div>
                    </div>
                  </div>

                  <div style={{ background: '#1E222E', border: '1px solid #2C3140', borderRadius: 12, padding: 14 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: '#F0F0F5', marginBottom: 10 }}>Contact Details</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12.5 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#AEAEB2' }}>Name</span>
                        <strong style={{ color: '#F0F0F5' }}>Ahmed Hassan</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#AEAEB2' }}>Phone</span>
                        <strong style={{ color: '#F0F0F5' }}>01012345678</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#AEAEB2' }}>Email</span>
                        <strong style={{ color: '#F0F0F5' }}>customer@example.com</strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Invoice Summary */}
                <div style={{ padding: '0 24px 18px' }}>
                  <div style={{ background: '#1E222E', border: '1px solid #353B4D', borderRadius: 12, padding: 16 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 13 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#AEAEB2' }}>Combined Weight</span>
                        <strong style={{ color: '#F0F0F5' }}>45.0 g</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#AEAEB2' }}>Pricing Rate</span>
                        <strong style={{ color: '#F0F0F5' }}>3.50 EGP/g</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#AEAEB2' }}>Slicing Fee</span>
                        <strong style={{ color: '#34C759' }}>Waived</strong>
                      </div>
                    </div>

                    <div style={{ borderTop: '1px solid #2C3140', marginTop: 10, paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 15.5, color: '#F0F0F5' }}>
                        {st.isCancelled ? 'Order Total' : emailPreviewStatus === 'queued' ? 'Estimated Total' : 'Confirmed Total'}
                      </strong>
                      <strong style={{ fontSize: 20, fontWeight: 900, color: st.isCancelled ? '#F87171' : '#FF8000' }}>
                        {st.isCancelled ? 'CANCELLED (0.00 EGP)' : '158.00 EGP'}
                      </strong>
                    </div>

                    {!st.isCancelled && (
                      <div style={{ marginTop: 10, padding: '9px 12px', background: '#161922', border: '1px solid #2C3140', borderRadius: 8, display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: '#AEAEB2' }}>
                        <span>50% Deposit: <strong style={{ color: '#34C759' }}>79 EGP</strong></span>
                        <span>{previewIsShipping ? 'Upon Delivery:' : 'Upon Pickup:'} <strong style={{ color: '#F0F0F5' }}>79 EGP</strong></span>
                      </div>
                    )}

                    <div style={{ fontSize: 11.5, color: '#7E828E', marginTop: 10 }}>
                      Calibrated for our 256 &times; 256 &times; 256 mm build plate. Etba3ly 3D Printing Workshop.
                    </div>
                  </div>
                </div>

                {/* Tracking Box & CTA */}
                <div style={{ padding: '4px 24px 24px', textAlign: 'center' }}>
                  <div style={{ maxWidth: 320, margin: '0 auto 14px', padding: '12px 16px', background: 'rgba(255, 128, 0, 0.08)', border: '1.5px dashed rgba(255, 128, 0, 0.45)', borderRadius: 12 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#AEAEB2', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 4 }}>
                      Tracking Code
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 900, fontFamily: 'monospace', color: '#FF8000', letterSpacing: '0.1em' }}>
                      JP-TEST99
                    </div>
                  </div>
                  <span style={{ display: 'inline-block', background: '#FF8000', color: '#FFFFFF', padding: '12px 30px', borderRadius: 8, fontSize: 14, fontWeight: 700 }}>
                    {st.cta}
                  </span>
                </div>

                {/* Footer */}
                <div style={{ padding: '18px 24px', background: '#12151D', borderTop: '1px solid #2A2F3D', textAlign: 'center', fontSize: 11, color: '#7E828E' }}>
                  <div style={{ marginBottom: 6 }}>
                    <span style={{ color: '#FF8000', fontWeight: 600 }}>WhatsApp Support</span>
                    <span style={{ margin: '0 8px', color: '#3C4254' }}>|</span>
                    <span style={{ color: '#FF8000', fontWeight: 600 }}>Email Support</span>
                  </div>
                  <div style={{ color: '#AEAEB2' }}>Etba3ly 3D Printing | Powered by Centurai Print OS</div>
                </div>
              </div>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
