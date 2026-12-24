import { useEffect, useMemo, useRef, useState } from 'react';
import MathNumberInput from './MathNumberInput';
import ProductArt from './ProductArt';
import {
  cloneStoreCatalogDefaults,
  normalizeStoreConfig,
} from '../data/storeProducts';
import { getColorHex } from '../utils/pricingEngine';
import {
  formatFileSize,
  uploadStoreImagesToSupabase,
} from '../utils/storeImageOptimizer';

// Minimal 1.5px stroke SVG icons (strictly zero emojis)
const StoreIcons = {
  Plus: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  ExternalLink: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </svg>
  ),
  Search: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7" />
      <line x1="20" y1="20" x2="16.2" y2="16.2" />
    </svg>
  ),
  Eye: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  EyeOff: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-7 0-11-7-11-7a21.8 21.8 0 0 1 5.06-5.94M9.9 4.24A10.4 10.4 0 0 1 12 4c7 0 11 7 11 7a21.8 21.8 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ),
  Copy: () => (
    <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  ),
  ChevronUp: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="18 15 12 9 6 15" />
    </svg>
  ),
  ChevronDown: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  ),
  ChevronLeft: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  ),
  ChevronRight: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  ),
  Trash: () => (
    <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  ),
  UploadCloud: () => (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 16l-4-4-4 4" />
      <path d="M12 12v9" />
      <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3" />
    </svg>
  ),
  X: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  ),
  Check: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ),
  Refresh: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="23 4 23 10 17 10" />
      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </svg>
  ),
};

const QUICK_BADGES = ['New', 'Popular', 'Custom', 'Limited'];

function makeMediaId() {
  return `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function slugifyId(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || `item-${Date.now()}`;
}

function getLiveStoreUrl() {
  if (typeof window === 'undefined') return '/store';
  const p = window.location.pathname.toLowerCase();
  if (p.startsWith('/3d-ejust')) return '/3D-EJUST/store';
  if (p.startsWith('/etba3ly.store')) return '/Etba3ly.store/store';
  return '/store';
}

function resolvePreviewThumb(product, resolveAsset) {
  const firstPhoto = product?.photos?.files?.[0];
  if (firstPhoto) {
    return /^https?:\/\//.test(firstPhoto) ? firstPhoto : resolveAsset(firstPhoto);
  }
  const firstImage = product?.images?.[0];
  if (firstImage) {
    return /^https?:\/\//.test(firstImage) ? firstImage : resolveAsset(firstImage);
  }
  return null;
}

function describeProductSummary(product) {
  const parts = [];
  const photoCount = Array.isArray(product?.photos?.files) ? product.photos.files.length : 0;
  if (photoCount > 0) parts.push(`${photoCount} photo${photoCount === 1 ? '' : 's'}`);
  if (Array.isArray(product.parts) && product.parts.length > 0) {
    parts.push(`${product.parts.length} part colors`);
  } else if (Array.isArray(product.colors) && product.colors.length > 0) {
    const isNamedStyles = typeof product.colors[0] === 'object';
    parts.push(isNamedStyles ? `${product.colors.length} styles` : `${product.colors.length} colors`);
  } else {
    parts.push('All colors');
  }
  for (const o of product.options || []) {
    if (o.type === 'choice' && Array.isArray(o.choices)) {
      parts.push(`${o.choices.length} ${(o.label || 'options').toLowerCase()}`);
    } else if (o.label) {
      parts.push('Custom input');
    }
  }
  return parts.join(' · ');
}

function computeDraftPricePreview(draft) {
  const base = Math.max(0, Number(draft?.price) || 0);
  const prices = [];
  if (draft?.colorMode === 'styles') {
    for (const s of draft.stylesList || []) {
      const p = s.price !== '' && Number.isFinite(Number(s.price)) ? Number(s.price) : base;
      prices.push(p);
    }
  }
  if (draft?.hasChoices) {
    for (const c of draft.choicesList || []) {
      if (c.price !== '' && Number.isFinite(Number(c.price))) {
        prices.push(Number(c.price));
      }
    }
  }
  if (prices.length === 0) return `Shows as ${base} EGP on store card`;
  const min = Math.min(...prices, base);
  const max = Math.max(...prices);
  const effectiveMin = draft?.hasChoices && draft.choicesList.every((c) => c.price !== '')
    ? Math.min(...prices)
    : min;
  if (max > effectiveMin) {
    return `Shows as ${effectiveMin} - ${max} EGP on store card`;
  }
  return `Shows as ${effectiveMin} EGP on store card`;
}

function detectColorMode(product) {
  if (Array.isArray(product.parts) && product.parts.length > 0) return 'parts';
  if (Array.isArray(product.colors) && product.colors.length > 0 && typeof product.colors[0] === 'object') {
    return 'styles';
  }
  return 'single';
}

function createDraftFromProduct(product, palette) {
  const p = product || {
    id: '',
    name: '',
    price: 100,
    description: '',
    art: 'cube',
    badge: '',
    in_stock: true,
    visible: true,
    useBuiltInRenders: false,
    photos: { files: [], credit: '' },
    images: [],
    colors: [],
    options: [],
  };

  const colorMode = detectColorMode(p);
  const singleColors = colorMode === 'single' && Array.isArray(p.colors)
    ? p.colors.map((c) => (typeof c === 'object' ? c.name : c)).filter(Boolean)
    : [];

  const partsList = colorMode === 'parts' && Array.isArray(p.parts)
    ? p.parts.map((pt) => ({
        key: pt.key || slugifyId(pt.label),
        label: pt.label || 'Part color',
        colors: Array.isArray(pt.colors) ? pt.colors.map((c) => (typeof c === 'object' ? c.name : c)) : [],
      }))
    : [
        { key: 'base', label: 'Primary color', colors: palette.slice(0, 4).map((c) => c.name) },
        { key: 'accent', label: 'Secondary color', colors: palette.slice(0, 4).map((c) => c.name) },
      ];

  const stylesList = colorMode === 'styles' && Array.isArray(p.colors)
    ? p.colors.map((c) => ({
        name: c.name || 'Style',
        hex: c.hex || '#D7262B',
        hasHex2: Boolean(c.hex2),
        hex2: c.hex2 || '#F4F4F6',
        price: Number.isFinite(Number(c.price)) ? String(c.price) : '',
      }))
    : [{ name: 'Standard Style', hex: '#D7262B', hasHex2: false, hex2: '#F4F4F6', price: '' }];

  const choiceOpt = (p.options || []).find((o) => o.type === 'choice');
  const textOpt = (p.options || []).find((o) => o.type !== 'choice');
  const mediaItems = (Array.isArray(p.photos?.files) ? p.photos.files : [])
    .filter(Boolean)
    .map((url) => ({
      id: makeMediaId(),
      url,
      previewUrl: null,
      rawFile: null,
      status: 'done',
      error: null,
      originalSize: null,
      optimizedSize: null,
      isLocalObjectUrl: false,
    }));

  return {
    originalId: p.id || null,
    id: p.id || '',
    name: p.name || '',
    price: Number(p.price) || 0,
    badge: p.badge || '',
    description: p.description || '',
    art: p.art || 'cube',
    in_stock: p.in_stock !== false,
    visible: p.visible !== false,
    mediaItems,
    photoCredit: p.photos?.credit || '',
    hasBuiltInRenders: Boolean(p.renders),
    useBuiltInRenders: p.useBuiltInRenders !== false,
    renders: p.renders || null,
    images: Array.isArray(p.images) ? [...p.images] : [],
    imagesByColor: p.imagesByColor || null,
    colorMode,
    useAllPaletteColors: colorMode === 'single' && (!Array.isArray(p.colors) || p.colors.length === 0),
    singleColors,
    partsList,
    colorLabel: p.colorLabel || 'Style',
    stylesList,
    hasChoices: Boolean(choiceOpt),
    choiceLabel: choiceOpt?.label || 'Size',
    choiceDefault: Number.isInteger(choiceOpt?.default) ? choiceOpt.default : 0,
    choicesList: choiceOpt && Array.isArray(choiceOpt.choices)
      ? choiceOpt.choices.map((ch) =>
          typeof ch === 'object'
            ? { label: ch.label || '', price: Number.isFinite(Number(ch.price)) ? String(ch.price) : '' }
            : { label: String(ch), price: '' }
        )
      : [
          { label: 'Standard', price: '' },
          { label: 'Large', price: '' },
        ],
    hasTextPrompt: Boolean(textOpt),
    textKey: textOpt?.key || 'custom_note',
    textType: textOpt?.type === 'spotify' ? 'spotify_or_text' : (textOpt?.type || 'text'),
    textLabel: textOpt?.label || 'Name or text to print',
    textPlaceholder: textOpt?.placeholder || 'Enter details...',
    textRequired: textOpt ? textOpt.required !== false : true,
    textMaxLength: Number(textOpt?.maxLength) || 60,
  };
}

function getStatusKey(product) {
  if (product.visible === false) return 'hidden';
  if (product.in_stock === false) return 'sold_out';
  return 'active';
}

function ToggleSwitch({ checked, onChange, label, hint, color = '#FF8000', theme }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', userSelect: 'none' }}>
      <span
        role="switch"
        aria-checked={checked}
        tabIndex={0}
        onClick={(e) => {
          e.preventDefault();
          onChange(!checked);
        }}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            onChange(!checked);
          }
        }}
        style={{
          width: 38,
          height: 22,
          borderRadius: 980,
          background: checked ? color : 'rgba(128,128,128,0.32)',
          position: 'relative',
          transition: 'background 0.18s ease',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 2,
            left: checked ? 18 : 2,
            width: 18,
            height: 18,
            borderRadius: '50%',
            background: '#fff',
            boxShadow: '0 1px 3px rgba(0,0,0,0.28)',
            transition: 'left 0.18s ease',
          }}
        />
      </span>
      <span style={{ display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: theme.text }}>{label}</span>
        {hint && <span style={{ fontSize: 11.5, color: theme.textSecondary }}>{hint}</span>}
      </span>
    </label>
  );
}

export default function AdminStoreManager({
  storeConfig,
  onSaveStoreConfig,
  workshopColors = '',
  supabase,
  theme,
  isAppleDark,
  addToast = () => {},
  resolveAsset = (p) => p,
}) {
  const baseConfig = useMemo(() => normalizeStoreConfig(storeConfig), [storeConfig]);
  const [localDraft, setLocalDraft] = useState(null);
  const draftConfig = localDraft || baseConfig;
  const dirty = localDraft !== null;
  const [saving, setSaving] = useState(false);

  const [subTab, setSubTab] = useState('products'); // 'products' | 'storefront'
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'sold_out' | 'hidden'

  const [editingProduct, setEditingProduct] = useState(null);
  const [isNewProduct, setIsNewProduct] = useState(false);
  const [savingModal, setSavingModal] = useState(false);
  const [isDropActive, setIsDropActive] = useState(false);
  const [isQuickDropActive, setIsQuickDropActive] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [dragMediaIndex, setDragMediaIndex] = useState(null);
  const [dragOverMediaIndex, setDragOverMediaIndex] = useState(null);

  const [newColorName, setNewColorName] = useState('');
  const [newColorHex, setNewColorHex] = useState('#FF7A12');

  const fileInputRef = useRef(null);
  const quickFileInputRef = useRef(null);
  const createdUrlsRef = useRef([]);

  const revokeAllTempUrls = () => {
    createdUrlsRef.current.forEach((u) => {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // Ignore already-revoked object URLs
      }
    });
    createdUrlsRef.current = [];
  };

  useEffect(() => () => revokeAllTempUrls(), []);

  const closeModal = () => {
    revokeAllTempUrls();
    setEditingProduct(null);
    setShowUrlInput(false);
    setPhotoUrlInput('');
    setIsDropActive(false);
    setDragMediaIndex(null);
    setDragOverMediaIndex(null);
  };

  const updateDraft = (updater) => {
    setLocalDraft((prev) => {
      const current = prev || baseConfig;
      return typeof updater === 'function' ? updater(current) : updater;
    });
  };

  const persistConfig = async (nextConfig) => {
    const payload = normalizeStoreConfig(nextConfig);
    setSaving(true);
    try {
      const ok = await onSaveStoreConfig(payload);
      if (ok !== false) {
        setLocalDraft(null);
        return true;
      }
      setLocalDraft(payload);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return draftConfig.products
      .map((p, index) => ({ p, index }))
      .filter(({ p }) => {
        if (statusFilter === 'active' && (p.visible === false || p.in_stock === false)) return false;
        if (statusFilter === 'sold_out' && p.in_stock !== false) return false;
        if (statusFilter === 'hidden' && p.visible !== false) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          String(p.description || '').toLowerCase().includes(q) ||
          String(p.badge || '').toLowerCase().includes(q)
        );
      });
  }, [draftConfig.products, searchQuery, statusFilter]);

  const counts = useMemo(() => {
    const all = draftConfig.products.length;
    const active = draftConfig.products.filter((p) => p.visible !== false && p.in_stock !== false).length;
    const soldOut = draftConfig.products.filter((p) => p.in_stock === false).length;
    const hidden = draftConfig.products.filter((p) => p.visible === false).length;
    return { all, active, soldOut, hidden };
  }, [draftConfig.products]);

  const isAnyUploading = useMemo(
    () => Boolean(editingProduct?.mediaItems?.some((m) => m.status === 'optimizing' || m.status === 'uploading')),
    [editingProduct]
  );

  // Instant parallel WebP optimization & upload
  const enqueueFilesForUpload = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f && f.size >= 0);
    if (!files.length) return;
    const imageFiles = files.filter((f) => String(f.type || '').startsWith('image/'));
    if (imageFiles.length === 0) {
      addToast('Please select image files (JPG, PNG, WebP, or GIF).', 'error');
      return;
    }

    const newEntries = imageFiles.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      createdUrlsRef.current.push(previewUrl);
      return {
        id: makeMediaId(),
        url: null,
        previewUrl,
        rawFile: file,
        status: 'optimizing',
        error: null,
        originalSize: file.size,
        optimizedSize: null,
        isLocalObjectUrl: true,
      };
    });

    setEditingProduct((prev) => {
      if (!prev) return prev;
      return { ...prev, mediaItems: [...(prev.mediaItems || []), ...newEntries] };
    });

    await uploadStoreImagesToSupabase(
      supabase,
      newEntries.map((e) => ({ id: e.id, file: e.rawFile })),
      {
        concurrency: 5,
        onItemUpdate: (id, patch) => {
          setEditingProduct((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              mediaItems: prev.mediaItems.map((m) => (m.id === id ? { ...m, ...patch } : m)),
            };
          });
        },
      }
    );
  };

  const handleQuickCreateFromFiles = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => String(f.type || '').startsWith('image/'));
    if (files.length === 0) {
      addToast('Please select image files (JPG, PNG, WebP, or GIF).', 'error');
      return;
    }
    const baseName = String(files[0].name || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const niceTitle = baseName
      ? baseName.replace(/\b\w/g, (ch) => ch.toUpperCase()).slice(0, 60)
      : '';

    const newEntries = files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      createdUrlsRef.current.push(previewUrl);
      return {
        id: makeMediaId(),
        url: null,
        previewUrl,
        rawFile: file,
        status: 'optimizing',
        error: null,
        originalSize: file.size,
        optimizedSize: null,
        isLocalObjectUrl: true,
      };
    });

    const draft = createDraftFromProduct(null, draftConfig.colors);
    draft.name = niceTitle;
    draft.mediaItems = newEntries;

    setIsNewProduct(true);
    setEditingProduct(draft);

    await uploadStoreImagesToSupabase(
      supabase,
      newEntries.map((e) => ({ id: e.id, file: e.rawFile })),
      {
        concurrency: 5,
        onItemUpdate: (id, patch) => {
          setEditingProduct((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              mediaItems: prev.mediaItems.map((m) => (m.id === id ? { ...m, ...patch } : m)),
            };
          });
        },
      }
    );
  };

  const handleRetryMedia = async (item) => {
    if (!item?.rawFile) return;
    await uploadStoreImagesToSupabase(
      supabase,
      [{ id: item.id, file: item.rawFile }],
      {
        concurrency: 1,
        onItemUpdate: (id, patch) => {
          setEditingProduct((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              mediaItems: prev.mediaItems.map((m) => (m.id === id ? { ...m, ...patch } : m)),
            };
          });
        },
      }
    );
  };

  const handleRemoveMedia = (id) => {
    setEditingProduct((prev) => {
      if (!prev) return prev;
      const target = prev.mediaItems.find((m) => m.id === id);
      if (target?.isLocalObjectUrl && target.previewUrl) {
        try {
          URL.revokeObjectURL(target.previewUrl);
        } catch {
          // Ignore already-revoked object URL
        }
      }
      return { ...prev, mediaItems: prev.mediaItems.filter((m) => m.id !== id) };
    });
  };

  const moveMediaItem = (fromIdx, toIdx) => {
    if (fromIdx === toIdx || toIdx < 0) return;
    setEditingProduct((prev) => {
      if (!prev || toIdx >= prev.mediaItems.length) return prev;
      const next = [...prev.mediaItems];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, mediaItems: next };
    });
  };

  // Support Ctrl+V image pasting inside the open Add/Edit Product modal
  useEffect(() => {
    if (!editingProduct) return;
    const onPaste = (e) => {
      const tag = String(e.target?.tagName || '').toLowerCase();
      if (tag === 'input' && e.target.type === 'text') {
        // Still allow pasting screenshots if clipboard contains image files
      }
      const items = Array.from(e.clipboardData?.items || []);
      const imgFiles = items
        .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
        .map((it) => it.getAsFile())
        .filter(Boolean);
      if (imgFiles.length > 0) {
        e.preventDefault();
        enqueueFilesForUpload(imgFiles);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  // Instant product-row actions (auto-save to DB immediately)
  const handleQuickPriceCommit = (productId, nextPrice) => {
    const num = Number(nextPrice);
    if (!Number.isFinite(num) || num < 0) return;
    const current = draftConfig.products.find((p) => p.id === productId);
    if (!current || Number(current.price) === num) return;
    const nextConfig = {
      ...draftConfig,
      products: draftConfig.products.map((p) => (p.id === productId ? { ...p, price: num } : p)),
    };
    persistConfig(nextConfig);
  };

  const handleToggleStock = (product) => {
    const nextConfig = {
      ...draftConfig,
      products: draftConfig.products.map((item) =>
        item.id === product.id ? { ...item, in_stock: product.in_stock === false } : item
      ),
    };
    persistConfig(nextConfig);
  };

  const handleToggleVisible = (product) => {
    const nextConfig = {
      ...draftConfig,
      products: draftConfig.products.map((item) =>
        item.id === product.id ? { ...item, visible: product.visible === false } : item
      ),
    };
    persistConfig(nextConfig);
  };

  const handleMoveProduct = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= draftConfig.products.length) return;
    const nextProducts = [...draftConfig.products];
    const [item] = nextProducts.splice(index, 1);
    nextProducts.splice(target, 0, item);
    persistConfig({ ...draftConfig, products: nextProducts });
  };

  const handleDuplicateProduct = (product) => {
    const copy = JSON.parse(JSON.stringify(product));
    copy.id = `${slugifyId(product.id)}-copy-${Date.now().toString().slice(-4)}`;
    copy.name = `${product.name} (Copy)`;
    const idx = draftConfig.products.findIndex((p) => p.id === product.id);
    const nextProducts = [...draftConfig.products];
    nextProducts.splice(idx + 1, 0, copy);
    persistConfig({ ...draftConfig, products: nextProducts });
  };

  const handleDeleteProduct = (product) => {
    if (!window.confirm(`Delete "${product.name}" from the Ready-Made Store?`)) return;
    const nextConfig = {
      ...draftConfig,
      products: draftConfig.products.filter((p) => p.id !== product.id),
    };
    persistConfig(nextConfig);
  };

  const handleResetCatalog = () => {
    if (!window.confirm('Reset all store products, colors, and headings back to defaults?')) return;
    persistConfig(cloneStoreCatalogDefaults());
  };

  const handleSaveModalProduct = async (e) => {
    if (e) e.preventDefault();
    if (!editingProduct || savingModal) return;

    if (isAnyUploading) {
      addToast('Please wait for photos to finish uploading.', 'info');
      return;
    }

    const nameTrimmed = editingProduct.name.trim();
    if (!nameTrimmed) {
      addToast('Product name is required.', 'error');
      return;
    }

    const failedCount = editingProduct.mediaItems.filter((m) => m.status === 'error').length;
    if (failedCount > 0) {
      addToast(`Remove or retry ${failedCount} failed photo(s) before saving.`, 'error');
      return;
    }

    const uploadedUrls = editingProduct.mediaItems
      .filter((m) => m.status === 'done' && m.url)
      .map((m) => m.url);

    const baseId = editingProduct.originalId || slugifyId(nameTrimmed);
    let finalId = baseId;
    if (isNewProduct && draftConfig.products.some((p) => p.id === finalId)) {
      finalId = `${baseId}-${Date.now().toString().slice(-4)}`;
    }

    const nextProduct = {
      id: finalId,
      name: nameTrimmed,
      price: Math.max(0, Number(editingProduct.price) || 0),
      description: editingProduct.description.trim(),
      art: editingProduct.art || 'cube',
      in_stock: editingProduct.in_stock !== false,
      visible: editingProduct.visible !== false,
      useBuiltInRenders: editingProduct.useBuiltInRenders !== false,
      images: editingProduct.images || [],
      ...(editingProduct.badge.trim() ? { badge: editingProduct.badge.trim() } : {}),
      ...(uploadedUrls.length > 0
        ? {
            photos: {
              files: uploadedUrls,
              ...(editingProduct.photoCredit.trim() ? { credit: editingProduct.photoCredit.trim() } : {}),
            },
          }
        : {}),
      ...(editingProduct.renders && editingProduct.useBuiltInRenders !== false
        ? { renders: editingProduct.renders }
        : {}),
      ...(editingProduct.imagesByColor ? { imagesByColor: editingProduct.imagesByColor } : {}),
    };

    if (editingProduct.colorMode === 'parts') {
      const cleanParts = editingProduct.partsList
        .filter((pt) => pt.label.trim())
        .map((pt) => ({
          key: pt.key || slugifyId(pt.label),
          label: pt.label.trim(),
          colors: pt.colors.length > 0 ? pt.colors : draftConfig.colors.slice(0, 4).map((c) => c.name),
        }));
      if (cleanParts.length > 0) nextProduct.parts = cleanParts;
    } else if (editingProduct.colorMode === 'styles') {
      const cleanStyles = editingProduct.stylesList
        .filter((s) => s.name.trim())
        .map((s) => ({
          name: s.name.trim(),
          hex: s.hex || '#D7262B',
          ...(s.hasHex2 ? { hex2: s.hex2 || '#F4F4F6' } : {}),
          ...(s.price !== '' && Number.isFinite(Number(s.price)) ? { price: Number(s.price) } : {}),
        }));
      nextProduct.colorLabel = editingProduct.colorLabel.trim() || 'Style';
      nextProduct.colors = cleanStyles;
    } else {
      nextProduct.colors = editingProduct.useAllPaletteColors ? [] : editingProduct.singleColors;
    }

    const nextOptions = [];
    if (editingProduct.hasChoices) {
      const cleanChoices = editingProduct.choicesList
        .filter((ch) => ch.label.trim())
        .map((ch) => {
          const pVal = ch.price !== '' && Number.isFinite(Number(ch.price)) ? Number(ch.price) : null;
          return pVal !== null ? { label: ch.label.trim(), price: pVal } : ch.label.trim();
        });
      if (cleanChoices.length > 0) {
        nextOptions.push({
          key: slugifyId(editingProduct.choiceLabel || 'size'),
          type: 'choice',
          label: editingProduct.choiceLabel.trim() || 'Size',
          choices: cleanChoices,
          default: Math.min(editingProduct.choiceDefault || 0, cleanChoices.length - 1),
        });
      }
    }
    if (editingProduct.hasTextPrompt && editingProduct.textLabel.trim()) {
      nextOptions.push({
        key: editingProduct.textKey || slugifyId(editingProduct.textLabel),
        type: editingProduct.textType || 'text',
        label: editingProduct.textLabel.trim(),
        placeholder: editingProduct.textPlaceholder.trim() || 'Enter details...',
        maxLength: Math.max(5, Math.min(500, Number(editingProduct.textMaxLength) || 60)),
        required: editingProduct.textRequired !== false,
      });
    }
    nextProduct.options = nextOptions;

    const nextConfig = {
      ...draftConfig,
      products: isNewProduct
        ? [...draftConfig.products, nextProduct]
        : draftConfig.products.map((p) => (p.id === editingProduct.originalId ? nextProduct : p)),
    };

    setSavingModal(true);
    try {
      const ok = await persistConfig(nextConfig);
      if (ok) {
        closeModal();
      }
    } finally {
      setSavingModal(false);
    }
  };

  const handleSyncWorkshopColors = () => {
    const names = String(workshopColors || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) {
      addToast('No workshop filament colors configured yet.', 'info');
      return;
    }
    updateDraft((prev) => {
      const merged = [...prev.colors];
      names.forEach((name) => {
        if (!merged.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
          merged.push({ name, hex: getColorHex(name) });
        }
      });
      return { ...prev, colors: merged };
    });
    addToast('Added workshop filament colors. Click Save Storefront Settings to publish.', 'info');
  };

  const inputStyle = {
    width: '100%',
    padding: '8px 11px',
    borderRadius: 8,
    background: theme.canvas,
    color: theme.text,
    border: `1px solid ${theme.border}`,
    fontSize: 13,
    boxSizing: 'border-box',
  };

  const pillBtn = (active = false) => ({
    padding: '6px 12px',
    borderRadius: 980,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    border: active ? '1px solid #FF8000' : `1px solid ${theme.border}`,
    background: active ? 'rgba(255, 128, 0, 0.14)' : theme.canvas,
    color: active ? '#FF8000' : theme.text,
    transition: 'all 0.15s ease',
  });

  const iconBtnStyle = (disabled = false, danger = false) => ({
    width: 30,
    height: 30,
    borderRadius: 7,
    border: danger ? '1px solid rgba(255, 59, 48, 0.25)' : `1px solid ${theme.border}`,
    background: danger ? 'rgba(255, 59, 48, 0.08)' : theme.canvas,
    color: danger ? theme.statusRed : theme.textSecondary,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.35 : 1,
    padding: 0,
    flexShrink: 0,
  });

  const cardStyle = {
    background: theme.canvas,
    border: `1px solid ${theme.border}`,
    borderRadius: 12,
    padding: 16,
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
  };

  const liveStoreUrl = getLiveStoreUrl();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Action Bar */}
      <div style={{
        background: theme.surface,
        borderRadius: 12,
        border: `1px solid ${theme.border}`,
        padding: '12px 16px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div style={{
            display: 'inline-flex',
            background: theme.canvas,
            border: `1px solid ${theme.border}`,
            borderRadius: 980,
            padding: 3,
            gap: 2,
          }}>
            {[
              { id: 'products', label: `Products (${draftConfig.products.length})` },
              { id: 'storefront', label: 'Storefront & Colors' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                style={{
                  padding: '5px 14px',
                  borderRadius: 980,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: subTab === tab.id ? 600 : 500,
                  background: subTab === tab.id ? theme.surface : 'transparent',
                  color: subTab === tab.id ? theme.text : theme.textSecondary,
                  boxShadow: subTab === tab.id ? (isAppleDark ? '0 1px 3px rgba(0,0,0,0.4)' : '0 1px 3px rgba(0,0,0,0.08)') : 'none',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span style={{
            marginLeft: 6,
            padding: '3px 9px',
            borderRadius: 980,
            fontSize: 11,
            fontWeight: 600,
            color: saving ? '#FF8000' : dirty ? theme.statusOrange : theme.statusGreen,
            background: saving || dirty ? 'rgba(255, 149, 0, 0.12)' : 'rgba(52, 199, 89, 0.1)',
            border: `1px solid ${saving || dirty ? 'rgba(255, 149, 0, 0.3)' : 'rgba(52, 199, 89, 0.25)'}`,
          }}>
            {saving ? 'Saving...' : dirty ? 'Unsaved changes' : 'Saved'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <a
            href={liveStoreUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 13px',
              borderRadius: 980,
              fontSize: 12,
              fontWeight: 600,
              background: theme.canvas,
              color: theme.text,
              border: `1px solid ${theme.border}`,
              textDecoration: 'none',
            }}
          >
            <StoreIcons.ExternalLink />
            View Live Store
          </a>

          <button
            type="button"
            onClick={() => {
              setIsNewProduct(true);
              setEditingProduct(createDraftFromProduct(null, draftConfig.colors));
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 16px',
              borderRadius: 980,
              fontSize: 12.5,
              fontWeight: 600,
              background: theme.buttonPrimaryBg,
              color: theme.buttonPrimaryText,
              border: 'none',
              cursor: 'pointer',
            }}
          >
            <StoreIcons.Plus />
            Add Product
          </button>
        </div>
      </div>

      {/* ─────────────────────── PRODUCTS TAB ─────────────────────── */}
      {subTab === 'products' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Quick-Upload Drop Bar */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => quickFileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                quickFileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!isQuickDropActive) setIsQuickDropActive(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setIsQuickDropActive(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsQuickDropActive(false);
              if (e.dataTransfer?.files?.length) {
                handleQuickCreateFromFiles(e.dataTransfer.files);
              }
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              flexWrap: 'wrap',
              padding: '16px 20px',
              borderRadius: 14,
              border: `1.5px dashed ${isQuickDropActive ? '#FF8000' : theme.border}`,
              background: isQuickDropActive
                ? 'rgba(255, 128, 0, 0.1)'
                : theme.surface,
              cursor: 'pointer',
              transition: 'all 0.18s ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 220, flex: 1 }}>
              <div style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: 'rgba(255, 128, 0, 0.14)',
                color: '#FF8000',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}>
                <StoreIcons.UploadCloud />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: theme.text }}>
                  Quick Upload to Store
                </div>
                <div style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
                  Drop product photos here to start uploading right away (1080px WebP, 5x parallel)
                </div>
              </div>
            </div>
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 16px',
              borderRadius: 980,
              fontSize: 12.5,
              fontWeight: 600,
              background: '#FF8000',
              color: '#fff',
              boxShadow: '0 6px 18px -6px rgba(255, 128, 0, 0.55)',
            }}>
              <StoreIcons.Plus />
              Choose Photos
            </span>
            <input
              ref={quickFileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                if (e.target.files?.length) {
                  handleQuickCreateFromFiles(e.target.files);
                }
                e.target.value = '';
              }}
              style={{ display: 'none' }}
            />
          </div>

        <div style={{
          background: theme.surface,
          borderRadius: 12,
          border: `1px solid ${theme.border}`,
          overflow: 'hidden',
        }}>
          {/* Search & Status Filter Toolbar */}
          <div style={{
            padding: '12px 16px',
            borderBottom: `1px solid ${theme.borderSubtle}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}>
            <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
              <span style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: theme.textTertiary,
                display: 'flex',
                pointerEvents: 'none',
              }}>
                <StoreIcons.Search />
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products..."
                style={{ ...inputStyle, paddingLeft: 32, borderRadius: 980, fontSize: 12.5 }}
              />
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                { id: 'all', label: `All (${counts.all})` },
                { id: 'active', label: `Active (${counts.active})` },
                { id: 'sold_out', label: `Sold Out (${counts.soldOut})` },
                { id: 'hidden', label: `Hidden (${counts.hidden})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  style={{ ...pillBtn(statusFilter === f.id), padding: '4px 11px', fontSize: 11.5 }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Product Rows */}
          {filteredProducts.length === 0 ? (
            <div style={{ padding: '40px 20px', textAlign: 'center', color: theme.textSecondary, fontSize: 13 }}>
              No products match your filter.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {filteredProducts.map(({ p, index: idx }, rowIdx) => {
                const thumb = resolvePreviewThumb(p, resolveAsset);
                const inStock = p.in_stock !== false;
                const visible = p.visible !== false;
                return (
                  <div
                    key={p.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 14,
                      padding: '12px 16px',
                      borderBottom: rowIdx < filteredProducts.length - 1 ? `1px solid ${theme.borderSubtle}` : 'none',
                      flexWrap: 'wrap',
                      opacity: visible ? 1 : 0.6,
                    }}
                  >
                    {/* Clickable Thumbnail + Title */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsNewProduct(false);
                        setEditingProduct(createDraftFromProduct(p, draftConfig.colors));
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        minWidth: 230,
                        flex: 1,
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{
                        width: 56,
                        height: 56,
                        borderRadius: 10,
                        background: theme.canvas,
                        border: `1px solid ${theme.border}`,
                        overflow: 'hidden',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}>
                        {thumb ? (
                          <img src={thumb} alt={p.name} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <ProductArt art={p.art || 'cube'} size={38} />
                        )}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 13.5, color: theme.text }}>{p.name}</strong>
                          {p.badge && (
                            <span style={{
                              padding: '1px 7px',
                              borderRadius: 980,
                              fontSize: 10,
                              fontWeight: 700,
                              background: 'rgba(255, 128, 0, 0.14)',
                              color: '#FF8000',
                            }}>
                              {p.badge}
                            </span>
                          )}
                          {!visible && (
                            <span style={{
                              padding: '1px 7px',
                              borderRadius: 980,
                              fontSize: 10,
                              fontWeight: 600,
                              background: theme.canvas,
                              color: theme.textTertiary,
                              border: `1px solid ${theme.border}`,
                            }}>
                              Hidden
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11.5, color: theme.textSecondary, marginTop: 3 }}>
                          {describeProductSummary(p)}
                        </div>
                      </div>
                    </button>

                    {/* Status + Inline Price + Actions */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => handleToggleStock(p)}
                        title={inStock ? 'Click to mark Sold Out' : 'Click to mark Active'}
                        style={{
                          padding: '5px 11px',
                          borderRadius: 980,
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                          border: inStock ? '1px solid rgba(52, 199, 89, 0.35)' : '1px solid rgba(255, 149, 0, 0.35)',
                          background: inStock ? 'rgba(52, 199, 89, 0.12)' : 'rgba(255, 149, 0, 0.12)',
                          color: inStock ? theme.statusGreen : theme.statusOrange,
                          minWidth: 74,
                        }}
                      >
                        {inStock ? 'Active' : 'Sold Out'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleVisible(p)}
                        title={visible ? 'Hide from store' : 'Show in store'}
                        aria-label={visible ? 'Hide from store' : 'Show in store'}
                        style={iconBtnStyle(false, false)}
                      >
                        {visible ? <StoreIcons.Eye /> : <StoreIcons.EyeOff />}
                      </button>

                      <MathNumberInput
                        precision={0}
                        commitOnEnter={true}
                        showPreviewBadge={false}
                        suffix="EGP"
                        value={p.price}
                        onValueChange={(val) =>
                          updateDraft((prev) => ({
                            ...prev,
                            products: prev.products.map((item) =>
                              item.id === p.id ? { ...item, price: Number(val) || 0 } : item
                            ),
                          }))
                        }
                        onCommit={(val) => handleQuickPriceCommit(p.id, val)}
                        style={{
                          width: 96,
                          padding: '6px 34px 6px 9px',
                          borderRadius: 7,
                          background: theme.canvas,
                          color: theme.text,
                          border: `1px solid ${theme.border}`,
                          fontSize: 12.5,
                          fontWeight: 600,
                        }}
                      />

                      <button
                        type="button"
                        onClick={() => {
                          setIsNewProduct(false);
                          setEditingProduct(createDraftFromProduct(p, draftConfig.colors));
                        }}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 7,
                          fontSize: 12,
                          fontWeight: 600,
                          background: theme.buttonSecondaryBg,
                          color: theme.text,
                          border: `1px solid ${theme.border}`,
                          cursor: 'pointer',
                        }}
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDuplicateProduct(p)}
                        title="Duplicate product"
                        aria-label="Duplicate product"
                        style={iconBtnStyle(false, false)}
                      >
                        <StoreIcons.Copy />
                      </button>

                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveProduct(idx, -1)}
                        title="Move up"
                        aria-label="Move up"
                        style={iconBtnStyle(idx === 0, false)}
                      >
                        <StoreIcons.ChevronUp />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draftConfig.products.length - 1}
                        onClick={() => handleMoveProduct(idx, 1)}
                        title="Move down"
                        aria-label="Move down"
                        style={iconBtnStyle(idx === draftConfig.products.length - 1, false)}
                      >
                        <StoreIcons.ChevronDown />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(p)}
                        title="Delete product"
                        aria-label="Delete product"
                        style={iconBtnStyle(false, true)}
                      >
                        <StoreIcons.Trash />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        </div>
      )}

      {/* ─────────────────── STOREFRONT & COLORS TAB ─────────────────── */}
      {subTab === 'storefront' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{
            background: theme.surface,
            borderRadius: 12,
            border: `1px solid ${theme.border}`,
            padding: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <ToggleSwitch
                checked={draftConfig.settings.enabled !== false}
                onChange={(val) => {
                  const next = {
                    ...draftConfig,
                    settings: { ...draftConfig.settings, enabled: val },
                  };
                  persistConfig(next);
                }}
                label="Store Enabled on Website"
                hint="When off, the Store link and homepage card are hidden from customers."
                theme={theme}
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => persistConfig(draftConfig)}
                style={{
                  padding: '8px 18px',
                  borderRadius: 980,
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: theme.buttonPrimaryBg,
                  color: theme.buttonPrimaryText,
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                {saving ? 'Saving...' : 'Save Storefront Settings'}
              </button>
            </div>

            <div style={{ borderTop: `1px solid ${theme.borderSubtle}`, paddingTop: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: theme.text }}>Store Color Palette ({draftConfig.colors.length})</div>
                  <div style={{ fontSize: 11.5, color: theme.textSecondary }}>Click any color swatch to adjust its hex value.</div>
                </div>
                <button type="button" onClick={handleSyncWorkshopColors} style={pillBtn(false)}>
                  Sync from Workshop Filament Colors
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                {draftConfig.colors.map((c, idx) => (
                  <div
                    key={`${c.name}-${idx}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '4px 10px',
                      borderRadius: 980,
                      background: theme.canvas,
                      border: `1px solid ${theme.border}`,
                      fontSize: 12,
                      color: theme.text,
                    }}
                  >
                    <input
                      type="color"
                      value={c.hex}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          colors: prev.colors.map((item, i) => (i === idx ? { ...item, hex: e.target.value } : item)),
                        }))
                      }
                      style={{ width: 18, height: 18, border: 'none', padding: 0, background: 'transparent', cursor: 'pointer' }}
                      title={`Pick hex for ${c.name}`}
                    />
                    <span style={{ fontWeight: 500 }}>{c.name}</span>
                    {draftConfig.colors.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            colors: prev.colors.filter((_, i) => i !== idx),
                          }))
                        }
                        aria-label={`Remove ${c.name}`}
                        style={{ background: 'transparent', border: 'none', color: theme.textTertiary, cursor: 'pointer', display: 'flex', padding: 0 }}
                      >
                        <StoreIcons.X />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="color"
                  value={newColorHex}
                  onChange={(e) => setNewColorHex(e.target.value)}
                  style={{ width: 34, height: 34, border: `1px solid ${theme.border}`, borderRadius: 8, background: theme.canvas, cursor: 'pointer' }}
                />
                <input
                  type="text"
                  placeholder="New color name (e.g. Silk Gold)"
                  value={newColorName}
                  onChange={(e) => setNewColorName(e.target.value)}
                  style={{ ...inputStyle, maxWidth: 230 }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const name = newColorName.trim();
                    if (!name) return;
                    if (draftConfig.colors.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
                      addToast('That color already exists in the Store palette.', 'error');
                      return;
                    }
                    updateDraft((prev) => ({
                      ...prev,
                      colors: [...prev.colors, { name, hex: newColorHex }],
                    }));
                    setNewColorName('');
                  }}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 600,
                    background: theme.buttonPrimaryBg,
                    color: theme.buttonPrimaryText,
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  + Add Color
                </button>
              </div>
            </div>

            <div style={{ borderTop: `1px solid ${theme.borderSubtle}`, paddingTop: 16 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: theme.text, marginBottom: 12 }}>Storefront & Homepage Text</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                {[
                  { key: 'store_title', label: 'Store Page Title' },
                  { key: 'store_subtitle', label: 'Store Page Subtitle' },
                  { key: 'entry_store_title', label: 'Homepage Store Card Title' },
                  { key: 'entry_store_desc', label: 'Homepage Store Card Description' },
                  { key: 'entry_custom_title', label: 'Homepage Custom Card Title' },
                  { key: 'entry_custom_desc', label: 'Homepage Custom Card Description' },
                ].map((f) => (
                  <div key={f.key}>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: theme.textSecondary, marginBottom: 5 }}>
                      {f.label}
                    </label>
                    <input
                      type="text"
                      value={draftConfig.settings[f.key] || ''}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          settings: { ...prev.settings, [f.key]: e.target.value },
                        }))
                      }
                      style={inputStyle}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div style={{
              borderTop: `1px solid ${theme.borderSubtle}`,
              paddingTop: 16,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
            }}>
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: theme.text }}>Reset Default Catalog</div>
                <div style={{ fontSize: 11.5, color: theme.textSecondary }}>Restores the built-in 7 products, colors, and headings.</div>
              </div>
              <button
                type="button"
                onClick={handleResetCatalog}
                style={{
                  padding: '7px 14px',
                  borderRadius: 980,
                  fontSize: 12,
                  fontWeight: 600,
                  background: 'rgba(255, 59, 48, 0.08)',
                  color: theme.statusRed,
                  border: '1px solid rgba(255, 59, 48, 0.28)',
                  cursor: 'pointer',
                }}
              >
                Reset Defaults
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────── SHOPIFY-STYLE ADD / EDIT PRODUCT MODAL ─────────────── */}
      {editingProduct && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10002,
            background: 'rgba(0, 0, 0, 0.62)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={closeModal}
        >
          <form
            onSubmit={handleSaveModalProduct}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
                const tag = (e.target?.tagName || '').toLowerCase();
                if (tag === 'input' || tag === 'select') {
                  e.preventDefault();
                }
              }
            }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 740,
              maxHeight: '92vh',
              background: theme.surface,
              color: theme.text,
              border: `1px solid ${theme.border}`,
              borderRadius: 16,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: isAppleDark ? '0 24px 64px rgba(0,0,0,0.72)' : '0 22px 54px rgba(0,0,0,0.2)',
            }}
          >
            {/* Sticky Modal Header */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              padding: '14px 20px',
              borderBottom: `1px solid ${theme.borderSubtle}`,
              flexWrap: 'wrap',
              background: theme.surface,
              flexShrink: 0,
            }}>
              <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700 }}>
                {isNewProduct ? 'Add Product' : `Edit ${editingProduct.name || 'Product'}`}
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <select
                  aria-label="Product status"
                  value={getStatusKey(editingProduct)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEditingProduct((prev) => ({
                      ...prev,
                      visible: v !== 'hidden',
                      in_stock: v !== 'sold_out',
                    }));
                  }}
                  style={{ ...inputStyle, width: 'auto', padding: '5px 10px', fontSize: 12, fontWeight: 600 }}
                >
                  <option value="active">Active</option>
                  <option value="sold_out">Sold Out</option>
                  <option value="hidden">Hidden</option>
                </select>
                <button
                  type="button"
                  onClick={closeModal}
                  style={{ padding: '6px 13px', borderRadius: 980, border: `1px solid ${theme.border}`, background: 'transparent', color: theme.textSecondary, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingModal || isAnyUploading}
                  style={{
                    padding: '6px 16px',
                    borderRadius: 980,
                    border: 'none',
                    background: isAnyUploading ? theme.textTertiary : theme.buttonPrimaryBg,
                    color: theme.buttonPrimaryText,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: savingModal || isAnyUploading ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isAnyUploading ? 'Uploading...' : savingModal ? 'Saving...' : isNewProduct ? 'Publish Product' : 'Save Product'}
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div style={{ padding: 20, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* 1. Basic Info */}
              <div style={cardStyle}>
                <div style={{ fontSize: 13, fontWeight: 700, color: theme.text }}>Basic Information</div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: theme.textSecondary, marginBottom: 5 }}>
                    Product Name
                  </label>
                  <input
                    type="text"
                    value={editingProduct.name}
                    onChange={(e) => setEditingProduct((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="e.g. Custom Name Keychain"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: theme.textSecondary, marginBottom: 5 }}>
                    Short Description
                  </label>
                  <textarea
                    rows={2}
                    value={editingProduct.description}
                    onChange={(e) => setEditingProduct((prev) => ({ ...prev, description: e.target.value }))}
                    placeholder="One or two clear sentences about the item..."
                    style={{ ...inputStyle, fontFamily: 'inherit', resize: 'vertical' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: theme.textSecondary, marginBottom: 5 }}>
                    Tag / Badge (optional)
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      value={editingProduct.badge}
                      onChange={(e) => setEditingProduct((prev) => ({ ...prev, badge: e.target.value }))}
                      placeholder="e.g. New, Popular"
                      style={{ ...inputStyle, maxWidth: 160 }}
                    />
                    {QUICK_BADGES.map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setEditingProduct((prev) => ({ ...prev, badge: b }))}
                        style={{ ...pillBtn(editingProduct.badge === b), padding: '4px 10px', fontSize: 11 }}
                      >
                        {b}
                      </button>
                    ))}
                    {editingProduct.badge && (
                      <button
                        type="button"
                        onClick={() => setEditingProduct((prev) => ({ ...prev, badge: '' }))}
                        style={{ background: 'transparent', border: 'none', color: theme.textTertiary, fontSize: 11.5, cursor: 'pointer', padding: '4px 6px' }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 2. Media Dropzone & Grid */}
              <div style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: theme.text }}>
                      Media ({editingProduct.mediaItems.length})
                    </div>
                    <div style={{ fontSize: 11.5, color: theme.textSecondary }}>
                      First photo is the Cover shown on the store grid. Drag thumbnails to reorder.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowUrlInput((v) => !v)}
                    style={{ background: 'transparent', border: 'none', color: '#FF8000', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '4px 6px' }}
                  >
                    {showUrlInput ? 'Hide URL input' : '+ Add from URL'}
                  </button>
                </div>

                {/* Dropzone */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!isDropActive) setIsDropActive(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setIsDropActive(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDropActive(false);
                    if (e.dataTransfer?.files?.length) {
                      enqueueFilesForUpload(e.dataTransfer.files);
                    }
                  }}
                  style={{
                    border: `2px dashed ${isDropActive ? '#FF8000' : theme.border}`,
                    background: isDropActive ? 'rgba(255, 128, 0, 0.08)' : theme.surface,
                    borderRadius: 12,
                    padding: '22px 16px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    transition: 'all 0.16s ease',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 6,
                    color: isDropActive ? '#FF8000' : theme.textSecondary,
                  }}
                >
                  <StoreIcons.UploadCloud />
                  <div style={{ fontSize: 13, fontWeight: 600, color: theme.text }}>
                    Drop product photos here, click to browse, or paste (Ctrl+V)
                  </div>
                  <div style={{ fontSize: 11.5, color: theme.textSecondary }}>
                    Auto-resized to 1080px fast WebP and uploaded 5 at a time
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => {
                      enqueueFilesForUpload(e.target.files);
                      e.target.value = '';
                    }}
                    style={{ display: 'none' }}
                  />
                </div>

                {/* Collapsible URL input */}
                {showUrlInput && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      value={photoUrlInput}
                      onChange={(e) => setPhotoUrlInput(e.target.value)}
                      placeholder="https://... or store/item/photo-1.webp"
                      style={{ ...inputStyle, flex: 1, minWidth: 200 }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const u = photoUrlInput.trim();
                        if (!u) return;
                        setEditingProduct((prev) => ({
                          ...prev,
                          mediaItems: [
                            ...prev.mediaItems,
                            {
                              id: makeMediaId(),
                              url: u,
                              previewUrl: null,
                              rawFile: null,
                              status: 'done',
                              error: null,
                              originalSize: null,
                              optimizedSize: null,
                              isLocalObjectUrl: false,
                            },
                          ],
                        }));
                        setPhotoUrlInput('');
                      }}
                      style={pillBtn(false)}
                    >
                      Add
                    </button>
                  </div>
                )}

                {/* Thumbnail Grid */}
                {editingProduct.mediaItems.length > 0 && (
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(126px, 1fr))',
                    gap: 10,
                  }}>
                    {editingProduct.mediaItems.map((item, idx) => {
                      const src = item.previewUrl || (item.url && (/^https?:\/\//.test(item.url) ? item.url : resolveAsset(item.url)));
                      const isCover = idx === 0;
                      const isBusy = item.status === 'optimizing' || item.status === 'uploading';
                      const isErr = item.status === 'error';
                      const savedPct =
                        item.originalSize && item.optimizedSize && item.optimizedSize < item.originalSize
                          ? Math.round((1 - item.optimizedSize / item.originalSize) * 100)
                          : 0;

                      return (
                        <div
                          key={item.id}
                          draggable={!isBusy}
                          onDragStart={() => setDragMediaIndex(idx)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragMediaIndex !== null && dragMediaIndex !== idx) {
                              setDragOverMediaIndex(idx);
                            }
                          }}
                          onDragLeave={() => {
                            if (dragOverMediaIndex === idx) setDragOverMediaIndex(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (dragMediaIndex !== null && dragMediaIndex !== idx) {
                              moveMediaItem(dragMediaIndex, idx);
                            }
                            setDragMediaIndex(null);
                            setDragOverMediaIndex(null);
                          }}
                          onDragEnd={() => {
                            setDragMediaIndex(null);
                            setDragOverMediaIndex(null);
                          }}
                          style={{
                            borderRadius: 10,
                            overflow: 'hidden',
                            background: theme.surface,
                            border: isErr
                              ? '1.5px solid #ff3b30'
                              : dragOverMediaIndex === idx
                                ? '2px solid #FF8000'
                                : isCover
                                  ? '2px solid #FF8000'
                                  : `1px solid ${theme.border}`,
                            display: 'flex',
                            flexDirection: 'column',
                            cursor: isBusy ? 'wait' : 'grab',
                          }}
                        >
                          <div style={{ position: 'relative', aspectRatio: '1 / 1', background: theme.canvas, overflow: 'hidden' }}>
                            {src && (
                              <img
                                src={src}
                                alt=""
                                draggable={false}
                                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', opacity: isBusy ? 0.55 : 1 }}
                              />
                            )}

                            {/* Cover badge */}
                            {isCover && !isErr && (
                              <span style={{
                                position: 'absolute',
                                top: 6,
                                left: 6,
                                padding: '2px 7px',
                                borderRadius: 980,
                                background: '#FF8000',
                                color: '#fff',
                                fontSize: 10,
                                fontWeight: 700,
                              }}>
                                Cover
                              </span>
                            )}

                            {/* Remove button */}
                            <button
                              type="button"
                              onClick={() => handleRemoveMedia(item.id)}
                              title="Remove photo"
                              aria-label="Remove photo"
                              style={{
                                position: 'absolute',
                                top: 6,
                                right: 6,
                                width: 24,
                                height: 24,
                                borderRadius: '50%',
                                border: 'none',
                                background: 'rgba(0,0,0,0.68)',
                                color: '#fff',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                padding: 0,
                              }}
                            >
                              <StoreIcons.X />
                            </button>

                            {/* Busy overlay */}
                            {isBusy && (
                              <div style={{
                                position: 'absolute',
                                inset: 0,
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 4,
                                background: 'rgba(0,0,0,0.45)',
                                color: '#fff',
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: 6,
                                textAlign: 'center',
                              }}>
                                <span>{item.status === 'optimizing' ? 'Optimizing...' : 'Uploading...'}</span>
                                {item.optimizedSize && (
                                  <span style={{ fontSize: 9.5, opacity: 0.9 }}>
                                    {formatFileSize(item.optimizedSize)}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Error overlay */}
                            {isErr && (
                              <div style={{
                                position: 'absolute',
                                inset: 0,
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 6,
                                background: 'rgba(0,0,0,0.72)',
                                color: '#fff',
                                padding: 6,
                                textAlign: 'center',
                              }}>
                                <span style={{ fontSize: 10, color: '#ff6961', fontWeight: 700 }}>
                                  {item.error || 'Failed'}
                                </span>
                                {item.rawFile && (
                                  <button
                                    type="button"
                                    onClick={() => handleRetryMedia(item)}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      padding: '3px 8px',
                                      borderRadius: 980,
                                      border: 'none',
                                      background: '#FF8000',
                                      color: '#fff',
                                      fontSize: 10,
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <StoreIcons.Refresh /> Retry
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Compression savings chip */}
                            {!isBusy && !isErr && savedPct > 0 && (
                              <span style={{
                                position: 'absolute',
                                bottom: 5,
                                left: 5,
                                padding: '2px 6px',
                                borderRadius: 6,
                                background: 'rgba(0,0,0,0.68)',
                                color: '#34c759',
                                fontSize: 9.5,
                                fontWeight: 700,
                              }}>
                                {formatFileSize(item.originalSize)} {'->'} {formatFileSize(item.optimizedSize)}
                              </span>
                            )}
                          </div>

                          {/* Card Footer Controls */}
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '5px 6px',
                            gap: 4,
                            borderTop: `1px solid ${theme.borderSubtle}`,
                          }}>
                            <div style={{ display: 'flex', gap: 3 }}>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveMediaItem(idx, idx - 1)}
                                title="Move left"
                                aria-label="Move left"
                                style={{ ...iconBtnStyle(idx === 0, false), width: 22, height: 22, borderRadius: 5 }}
                              >
                                <StoreIcons.ChevronLeft />
                              </button>
                              <button
                                type="button"
                                disabled={idx === editingProduct.mediaItems.length - 1}
                                onClick={() => moveMediaItem(idx, idx + 1)}
                                title="Move right"
                                aria-label="Move right"
                                style={{ ...iconBtnStyle(idx === editingProduct.mediaItems.length - 1, false), width: 22, height: 22, borderRadius: 5 }}
                              >
                                <StoreIcons.ChevronRight />
                              </button>
                            </div>
                            {!isCover ? (
                              <button
                                type="button"
                                onClick={() => moveMediaItem(idx, 0)}
                                style={{
                                  fontSize: 10,
                                  fontWeight: 600,
                                  padding: '2px 7px',
                                  borderRadius: 5,
                                  border: `1px solid ${theme.border}`,
                                  background: 'transparent',
                                  color: theme.text,
                                  cursor: 'pointer',
                                }}
                              >
                                Set Cover
                              </button>
                            ) : (
                              <span style={{ fontSize: 10, fontWeight: 600, color: theme.statusGreen }}>Primary</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {editingProduct.hasBuiltInRenders && (
                  <div style={{ paddingTop: 4 }}>
                    <ToggleSwitch
                      checked={editingProduct.useBuiltInRenders !== false}
                      onChange={(val) => setEditingProduct((prev) => ({ ...prev, useBuiltInRenders: val }))}
                      label="Show interactive 3D color preview slides after photos"
                      theme={theme}
                    />
                  </div>
                )}
              </div>

              {/* 3. Pricing */}
              <div style={cardStyle}>
                <div style={{ fontSize: 13, fontWeight: 700, color: theme.text }}>Pricing</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                  <div style={{ width: 160 }}>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: theme.textSecondary, marginBottom: 5 }}>
                      Base Price (EGP)
                    </label>
                    <MathNumberInput
                      precision={0}
                      commitOnEnter={true}
                      suffix="EGP"
                      value={editingProduct.price}
                      onValueChange={(val) => setEditingProduct((prev) => ({ ...prev, price: Number(val) || 0 }))}
                      style={{ ...inputStyle, paddingRight: 40, fontWeight: 700 }}
                    />
                  </div>
                  <div style={{ fontSize: 12, color: theme.textSecondary, paddingTop: 18 }}>
                    {computeDraftPricePreview(editingProduct)}
                  </div>
                </div>
              </div>

              {/* 4. Color & Style Options */}
              <div style={cardStyle}>
                <div style={{ fontSize: 13, fontWeight: 700, color: theme.text }}>Color & Style Options</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[
                    { id: 'single', label: 'Single Color' },
                    { id: 'parts', label: 'Multi-Part Colors' },
                    { id: 'styles', label: 'Styles with Prices' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setEditingProduct((prev) => ({ ...prev, colorMode: m.id }))}
                      style={pillBtn(editingProduct.colorMode === m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {editingProduct.colorMode === 'single' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <ToggleSwitch
                      checked={editingProduct.useAllPaletteColors}
                      onChange={(val) => setEditingProduct((prev) => ({ ...prev, useAllPaletteColors: val }))}
                      label="Offer all Store palette colors"
                      theme={theme}
                    />
                    {!editingProduct.useAllPaletteColors && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {draftConfig.colors.map((c) => {
                          const active = editingProduct.singleColors.includes(c.name);
                          return (
                            <button
                              key={c.name}
                              type="button"
                              onClick={() =>
                                setEditingProduct((prev) => ({
                                  ...prev,
                                  singleColors: active
                                    ? prev.singleColors.filter((x) => x !== c.name)
                                    : [...prev.singleColors, c.name],
                                }))
                              }
                              style={{ ...pillBtn(active), display: 'inline-flex', alignItems: 'center', gap: 6 }}
                            >
                              <span style={{
                                width: 12,
                                height: 12,
                                borderRadius: '50%',
                                background: c.hex,
                                border: '1px solid rgba(255,255,255,0.35)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }} />
                              {c.name}
                              {active && <StoreIcons.Check />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {editingProduct.colorMode === 'parts' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {editingProduct.partsList.map((pt, pIdx) => (
                      <div key={pIdx} style={{ padding: 12, borderRadius: 10, background: theme.surface, border: `1px solid ${theme.border}` }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                          <input
                            type="text"
                            value={pt.label}
                            placeholder="Part label (e.g. Blade color)"
                            onChange={(e) =>
                              setEditingProduct((prev) => ({
                                ...prev,
                                partsList: prev.partsList.map((item, i) =>
                                  i === pIdx ? { ...item, label: e.target.value } : item
                                ),
                              }))
                            }
                            style={inputStyle}
                          />
                          {editingProduct.partsList.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingProduct((prev) => ({
                                  ...prev,
                                  partsList: prev.partsList.filter((_, i) => i !== pIdx),
                                }))
                              }
                              style={iconBtnStyle(false, true)}
                              title="Remove part"
                              aria-label="Remove part"
                            >
                              <StoreIcons.Trash />
                            </button>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                          {draftConfig.colors.map((c) => {
                            const active = pt.colors.includes(c.name);
                            return (
                              <button
                                key={c.name}
                                type="button"
                                onClick={() =>
                                  setEditingProduct((prev) => ({
                                    ...prev,
                                    partsList: prev.partsList.map((item, i) =>
                                      i === pIdx
                                        ? {
                                            ...item,
                                            colors: active
                                              ? item.colors.filter((x) => x !== c.name)
                                              : [...item.colors, c.name],
                                          }
                                        : item
                                    ),
                                  }))
                                }
                                style={{ ...pillBtn(active), padding: '4px 9px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                              >
                                <span style={{ width: 9, height: 9, borderRadius: '50%', background: c.hex }} />
                                {c.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingProduct((prev) => ({
                          ...prev,
                          partsList: [
                            ...prev.partsList,
                            { key: `part_${prev.partsList.length + 1}`, label: 'Extra part color', colors: draftConfig.colors.slice(0, 4).map((c) => c.name) },
                          ],
                        }))
                      }
                      style={{ ...pillBtn(false), alignSelf: 'flex-start' }}
                    >
                      + Add Part
                    </button>
                  </div>
                )}

                {editingProduct.colorMode === 'styles' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input
                      type="text"
                      value={editingProduct.colorLabel}
                      onChange={(e) => setEditingProduct((prev) => ({ ...prev, colorLabel: e.target.value }))}
                      placeholder="Picker label (e.g. Style)"
                      style={{ ...inputStyle, maxWidth: 220 }}
                    />
                    {editingProduct.stylesList.map((st, sIdx) => (
                      <div key={sIdx} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          value={st.name}
                          placeholder="Style name"
                          onChange={(e) =>
                            setEditingProduct((prev) => ({
                              ...prev,
                              stylesList: prev.stylesList.map((item, i) => (i === sIdx ? { ...item, name: e.target.value } : item)),
                            }))
                          }
                          style={{ ...inputStyle, flex: 1, minWidth: 140 }}
                        />
                        <input
                          type="color"
                          value={st.hex}
                          onChange={(e) =>
                            setEditingProduct((prev) => ({
                              ...prev,
                              stylesList: prev.stylesList.map((item, i) => (i === sIdx ? { ...item, hex: e.target.value } : item)),
                            }))
                          }
                          title="Primary color"
                        />
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5 }}>
                          <input
                            type="checkbox"
                            checked={st.hasHex2}
                            onChange={(e) =>
                              setEditingProduct((prev) => ({
                                ...prev,
                                stylesList: prev.stylesList.map((item, i) => (i === sIdx ? { ...item, hasHex2: e.target.checked } : item)),
                              }))
                            }
                          />
                          2nd
                        </label>
                        {st.hasHex2 && (
                          <input
                            type="color"
                            value={st.hex2}
                            onChange={(e) =>
                              setEditingProduct((prev) => ({
                                ...prev,
                                stylesList: prev.stylesList.map((item, i) => (i === sIdx ? { ...item, hex2: e.target.value } : item)),
                              }))
                            }
                            title="Second color"
                          />
                        )}
                        <input
                          type="number"
                          value={st.price}
                          placeholder="Price EGP"
                          onChange={(e) =>
                            setEditingProduct((prev) => ({
                              ...prev,
                              stylesList: prev.stylesList.map((item, i) => (i === sIdx ? { ...item, price: e.target.value } : item)),
                            }))
                          }
                          style={{ ...inputStyle, width: 100 }}
                        />
                        {editingProduct.stylesList.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingProduct((prev) => ({
                                ...prev,
                                stylesList: prev.stylesList.filter((_, i) => i !== sIdx),
                              }))
                            }
                            style={iconBtnStyle(false, true)}
                            aria-label="Remove style"
                          >
                            <StoreIcons.Trash />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingProduct((prev) => ({
                          ...prev,
                          stylesList: [...prev.stylesList, { name: '', hex: '#1F5FD1', hasHex2: false, hex2: '#F4F4F6', price: '' }],
                        }))
                      }
                      style={{ ...pillBtn(false), alignSelf: 'flex-start' }}
                    >
                      + Add Style
                    </button>
                  </div>
                )}
              </div>

              {/* 5. Sizes / Variant Choices */}
              <div style={cardStyle}>
                <ToggleSwitch
                  checked={editingProduct.hasChoices}
                  onChange={(val) => setEditingProduct((prev) => ({ ...prev, hasChoices: val }))}
                  label="Add size or variant buttons"
                  hint="Let customers pick options like Small / Standard / Large with optional prices."
                  theme={theme}
                />

                {editingProduct.hasChoices && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 4 }}>
                    <input
                      type="text"
                      value={editingProduct.choiceLabel}
                      onChange={(e) => setEditingProduct((prev) => ({ ...prev, choiceLabel: e.target.value }))}
                      placeholder="Group label (e.g. Size, Magazine)"
                      style={{ ...inputStyle, maxWidth: 220 }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '52px 1fr 125px 32px', gap: 8, fontSize: 10.5, fontWeight: 700, color: theme.textTertiary, textTransform: 'uppercase', paddingInline: 2 }}>
                      <span>Default</span>
                      <span>Option Label</span>
                      <span>Price (EGP)</span>
                      <span />
                    </div>
                    {editingProduct.choicesList.map((ch, cIdx) => (
                      <div key={cIdx} style={{ display: 'grid', gridTemplateColumns: '52px 1fr 125px 32px', gap: 8, alignItems: 'center' }}>
                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                          <input
                            type="radio"
                            name="choiceDefault"
                            checked={editingProduct.choiceDefault === cIdx}
                            onChange={() => setEditingProduct((prev) => ({ ...prev, choiceDefault: cIdx }))}
                            title="Default selected"
                          />
                        </div>
                        <input
                          type="text"
                          value={ch.label}
                          placeholder="e.g. Standard"
                          onChange={(e) =>
                            setEditingProduct((prev) => ({
                              ...prev,
                              choicesList: prev.choicesList.map((item, i) => (i === cIdx ? { ...item, label: e.target.value } : item)),
                            }))
                          }
                          style={inputStyle}
                        />
                        <input
                          type="number"
                          value={ch.price}
                          placeholder="Same as base"
                          onChange={(e) =>
                            setEditingProduct((prev) => ({
                              ...prev,
                              choicesList: prev.choicesList.map((item, i) => (i === cIdx ? { ...item, price: e.target.value } : item)),
                            }))
                          }
                          style={inputStyle}
                        />
                        {editingProduct.choicesList.length > 1 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingProduct((prev) => ({
                                ...prev,
                                choicesList: prev.choicesList.filter((_, i) => i !== cIdx),
                              }))
                            }
                            style={iconBtnStyle(false, true)}
                            aria-label="Remove choice"
                          >
                            <StoreIcons.Trash />
                          </button>
                        ) : (
                          <span />
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingProduct((prev) => ({
                          ...prev,
                          choicesList: [...prev.choicesList, { label: '', price: '' }],
                        }))
                      }
                      style={{ ...pillBtn(false), alignSelf: 'flex-start' }}
                    >
                      + Add Choice
                    </button>
                  </div>
                )}
              </div>

              {/* 6. Customer Personalization Field */}
              <div style={cardStyle}>
                <ToggleSwitch
                  checked={editingProduct.hasTextPrompt}
                  onChange={(val) => setEditingProduct((prev) => ({ ...prev, hasTextPrompt: val }))}
                  label="Ask customer for custom text or link"
                  hint="Add a field for a name, Spotify song, or special engraving."
                  theme={theme}
                />

                {editingProduct.hasTextPrompt && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 11, color: theme.textTertiary, alignSelf: 'center', marginRight: 4 }}>Quick presets:</span>
                      {[
                        { label: 'Custom Name', key: 'text', type: 'text', fieldLabel: 'Name or word to print', placeholder: 'e.g. Mazen', max: 14 },
                        { label: 'Spotify Song / Link', key: 'song', type: 'spotify_or_text', fieldLabel: 'Spotify link or song + artist', placeholder: 'Paste Spotify link or type Song - Artist', max: 300 },
                        { label: 'Custom Note', key: 'custom_note', type: 'text', fieldLabel: 'Personalization note', placeholder: 'Tell us what to customize...', max: 120 },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            setEditingProduct((prev) => ({
                              ...prev,
                              textKey: preset.key,
                              textType: preset.type,
                              textLabel: preset.fieldLabel,
                              textPlaceholder: preset.placeholder,
                              textMaxLength: preset.max,
                            }))
                          }
                          style={{ ...pillBtn(false), padding: '4px 10px', fontSize: 11 }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 11.5, color: theme.textSecondary, marginBottom: 4 }}>Field Label</label>
                        <input
                          type="text"
                          value={editingProduct.textLabel}
                          onChange={(e) => setEditingProduct((prev) => ({ ...prev, textLabel: e.target.value }))}
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 11.5, color: theme.textSecondary, marginBottom: 4 }}>Placeholder</label>
                        <input
                          type="text"
                          value={editingProduct.textPlaceholder}
                          onChange={(e) => setEditingProduct((prev) => ({ ...prev, textPlaceholder: e.target.value }))}
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 11.5, color: theme.textSecondary, marginBottom: 4 }}>Input Type</label>
                        <select
                          value={editingProduct.textType}
                          onChange={(e) => setEditingProduct((prev) => ({ ...prev, textType: e.target.value }))}
                          style={inputStyle}
                        >
                          <option value="text">Any text</option>
                          <option value="spotify_or_text">Spotify link or song name</option>
                          <option value="spotify">Strict Spotify link</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 11.5, color: theme.textSecondary, marginBottom: 4 }}>Max Length</label>
                        <input
                          type="number"
                          value={editingProduct.textMaxLength}
                          onChange={(e) => setEditingProduct((prev) => ({ ...prev, textMaxLength: e.target.value }))}
                          style={inputStyle}
                        />
                      </div>
                    </div>

                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer', color: theme.text }}>
                      <input
                        type="checkbox"
                        checked={editingProduct.textRequired}
                        onChange={(e) => setEditingProduct((prev) => ({ ...prev, textRequired: e.target.checked }))}
                      />
                      Required field before checkout
                    </label>
                  </div>
                )}
              </div>
            </div>

            {/* Sticky Modal Footer */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              padding: '12px 20px',
              borderTop: `1px solid ${theme.borderSubtle}`,
              background: theme.surface,
              flexShrink: 0,
              flexWrap: 'wrap',
            }}>
              <span style={{ fontSize: 11.5, color: theme.textSecondary }}>
                {isAnyUploading
                  ? 'Waiting for photos to finish uploading...'
                  : 'Changes publish straight to the live store on save.'}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={closeModal}
                  style={{ padding: '8px 16px', borderRadius: 980, border: `1px solid ${theme.border}`, background: 'transparent', color: theme.textSecondary, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingModal || isAnyUploading}
                  style={{
                    padding: '8px 22px',
                    borderRadius: 980,
                    border: 'none',
                    background: isAnyUploading ? theme.textTertiary : theme.buttonPrimaryBg,
                    color: theme.buttonPrimaryText,
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: savingModal || isAnyUploading ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isAnyUploading ? 'Uploading photos...' : savingModal ? 'Saving...' : isNewProduct ? 'Publish Product' : 'Save Product'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
