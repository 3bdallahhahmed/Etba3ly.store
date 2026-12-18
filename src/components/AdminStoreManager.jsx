import { useMemo, useState } from 'react';
import MathNumberInput from './MathNumberInput';
import ProductArt from './ProductArt';
import {
  cloneStoreCatalogDefaults,
  normalizeStoreConfig,
} from '../data/storeProducts';
import { getColorHex } from '../utils/pricingEngine';

function slugifyId(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || `item-${Date.now()}`;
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

function describeVariants(product) {
  const chips = [];
  if (Array.isArray(product.parts) && product.parts.length > 0) {
    chips.push(`${product.parts.length} part colors`);
  } else if (Array.isArray(product.colors) && product.colors.length > 0) {
    const isNamedStyles = typeof product.colors[0] === 'object';
    chips.push(isNamedStyles ? `${product.colors.length} styles` : `${product.colors.length} colors`);
  } else {
    chips.push('All store colors');
  }
  for (const o of product.options || []) {
    if (o.type === 'choice' && Array.isArray(o.choices)) {
      chips.push(`${o.choices.length} ${o.label?.toLowerCase() || 'choices'}`);
    } else if (o.label) {
      chips.push('Custom text/link');
    }
  }
  return chips.join(' · ');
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
    photoFiles: Array.isArray(p.photos?.files) ? [...p.photos.files] : [],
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

  const [editingProduct, setEditingProduct] = useState(null);
  const [isNewProduct, setIsNewProduct] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoUrlInput, setPhotoUrlInput] = useState('');

  const [showPaletteCard, setShowPaletteCard] = useState(false);
  const [newColorName, setNewColorName] = useState('');
  const [newColorHex, setNewColorHex] = useState('#FF7A12');

  const updateDraft = (updater) => {
    setLocalDraft((prev) => {
      const current = prev || baseConfig;
      return typeof updater === 'function' ? updater(current) : updater;
    });
  };

  const handleSaveAll = async (overrideConfig = null) => {
    const payload = normalizeStoreConfig(overrideConfig || draftConfig);
    setSaving(true);
    try {
      const ok = await onSaveStoreConfig(payload);
      if (ok !== false) {
        setLocalDraft(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickPriceCommit = (productId, nextPrice) => {
    const num = Number(nextPrice);
    if (!Number.isFinite(num) || num < 0) return;
    const current = draftConfig.products.find((p) => p.id === productId);
    if (!current || Number(current.price) === num) return;
    const nextConfig = {
      ...draftConfig,
      products: draftConfig.products.map((p) => (p.id === productId ? { ...p, price: num } : p)),
    };
    setLocalDraft(nextConfig);
    handleSaveAll(nextConfig);
  };

  const handleMoveProduct = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= draftConfig.products.length) return;
    updateDraft((prev) => {
      const next = [...prev.products];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...prev, products: next };
    });
  };

  const handleDeleteProduct = (product) => {
    if (!window.confirm(`Remove "${product.name}" from the Ready-Made Store?`)) return;
    updateDraft((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== product.id),
    }));
    addToast(`Removed ${product.name}. Click Save Store Changes to publish.`, 'info');
  };

  const handleResetCatalog = () => {
    if (!window.confirm('Reset all store products, colors, and headings back to defaults?')) return;
    const defaults = cloneStoreCatalogDefaults();
    setLocalDraft(defaults);
    addToast('Catalog reset to defaults. Click Save Store Changes to publish.', 'info');
  };

  const handleUploadPhotos = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    if (!supabase) {
      addToast('Database storage unavailable for photo upload.', 'error');
      return;
    }

    setUploadingPhoto(true);
    try {
      const uploadedUrls = [];
      for (const file of files) {
        const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `store/${Date.now()}-${cleanName}`;
        const { error: uploadErr } = await supabase.storage.from('gallery-media').upload(path, file);
        if (uploadErr) throw uploadErr;
        const { data: pub } = supabase.storage.from('gallery-media').getPublicUrl(path);
        if (pub?.publicUrl) uploadedUrls.push(pub.publicUrl);
      }
      if (uploadedUrls.length > 0) {
        setEditingProduct((prev) => ({
          ...prev,
          photoFiles: [...(prev.photoFiles || []), ...uploadedUrls],
        }));
        addToast(`Uploaded ${uploadedUrls.length} photo(s)`, 'success');
      }
    } catch (err) {
      addToast('Photo upload failed: ' + (err.message || err), 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveModalProduct = (e) => {
    e.preventDefault();
    if (!editingProduct) return;
    const nameTrimmed = editingProduct.name.trim();
    if (!nameTrimmed) {
      addToast('Product name is required.', 'error');
      return;
    }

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
      ...(editingProduct.photoFiles.length > 0
        ? {
            photos: {
              files: editingProduct.photoFiles,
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
      if (cleanParts.length > 0) {
        nextProduct.parts = cleanParts;
      }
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

    updateDraft((prev) => ({
      ...prev,
      products: isNewProduct
        ? [...prev.products, nextProduct]
        : prev.products.map((p) => (p.id === editingProduct.originalId ? nextProduct : p)),
    }));
    setEditingProduct(null);
    setPhotoUrlInput('');
    addToast(
      isNewProduct
        ? `Added "${nextProduct.name}". Click Save Store Changes to publish live.`
        : `Updated "${nextProduct.name}". Click Save Store Changes to publish live.`,
      'info'
    );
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
    addToast('Synced workshop filament colors into Store palette.', 'success');
  };

  const inputStyle = {
    width: '100%',
    padding: '7px 10px',
    borderRadius: 6,
    background: theme.canvas,
    color: theme.text,
    border: `1px solid ${theme.border}`,
    fontSize: 13,
    boxSizing: 'border-box',
  };

  const pillBtn = (active = false) => ({
    padding: '5px 12px',
    borderRadius: 980,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    border: active ? '1px solid #FF8000' : `1px solid ${theme.border}`,
    background: active ? 'rgba(255, 128, 0, 0.14)' : theme.buttonSecondaryBg,
    color: active ? '#FF8000' : theme.text,
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top Action Bar */}
      <div style={{
        background: theme.surface,
        borderRadius: 12,
        border: `1px solid ${theme.border}`,
        padding: '16px 20px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: theme.text }}>
            <input
              type="checkbox"
              checked={draftConfig.settings.enabled !== false}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, enabled: e.target.checked },
                }))
              }
            />
            Store Enabled on Website
          </label>
          {dirty && (
            <span style={{
              padding: '2px 9px',
              borderRadius: 980,
              fontSize: 11,
              fontWeight: 600,
              background: 'rgba(255, 149, 0, 0.14)',
              color: theme.statusOrange,
              border: '1px solid rgba(255, 149, 0, 0.35)',
            }}>
              Unsaved changes
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleResetCatalog}
            style={{
              padding: '7px 14px',
              borderRadius: 980,
              fontSize: 12,
              fontWeight: 500,
              background: 'transparent',
              color: theme.textSecondary,
              border: `1px solid ${theme.border}`,
              cursor: 'pointer',
            }}
          >
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={() => {
              setIsNewProduct(true);
              setEditingProduct(createDraftFromProduct(null, draftConfig.colors));
            }}
            style={{
              padding: '7px 14px',
              borderRadius: 980,
              fontSize: 12,
              fontWeight: 600,
              background: theme.buttonSecondaryBg,
              color: theme.buttonSecondaryText,
              border: `1px solid ${theme.border}`,
              cursor: 'pointer',
            }}
          >
            + Add Product
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveAll()}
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
            {saving ? 'Saving...' : 'Save Store Changes'}
          </button>
        </div>
      </div>

      {/* Products List */}
      <div style={{
        background: theme.surface,
        borderRadius: 12,
        border: `1px solid ${theme.border}`,
        overflow: 'hidden',
      }}>
        <div style={{ padding: '14px 20px', borderBottom: `1px solid ${theme.borderSubtle}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: theme.text }}>
              Store Products ({draftConfig.products.length})
            </div>
            <div style={{ fontSize: 11.5, color: theme.textSecondary }}>
              Edit base prices inline, toggle stock/visibility, reorder, or customize photos, colors, and sizes.
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {draftConfig.products.map((p, idx) => {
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
                  padding: '12px 20px',
                  borderBottom: idx < draftConfig.products.length - 1 ? `1px solid ${theme.borderSubtle}` : 'none',
                  flexWrap: 'wrap',
                  opacity: visible ? 1 : 0.62,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 220, flex: 1 }}>
                  <div style={{
                    width: 52,
                    height: 52,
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
                      <img src={thumb} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <ProductArt art={p.art || 'cube'} size={38} />
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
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
                        <span style={{ fontSize: 10.5, fontWeight: 600, color: theme.textTertiary }}>Hidden</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, color: theme.textSecondary, marginTop: 2 }}>
                      {describeVariants(p)}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 11, color: theme.textSecondary, fontWeight: 600 }}>Base EGP</span>
                    <MathNumberInput
                      precision={0}
                      showPreviewBadge={false}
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
                        width: 78,
                        padding: '5px 8px',
                        borderRadius: 6,
                        background: theme.canvas,
                        color: theme.text,
                        border: `1px solid ${theme.border}`,
                        fontSize: 12.5,
                      }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        products: prev.products.map((item) =>
                          item.id === p.id ? { ...item, in_stock: !inStock } : item
                        ),
                      }))
                    }
                    style={{
                      padding: '4px 10px',
                      borderRadius: 980,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: inStock ? '1px solid rgba(52, 199, 89, 0.35)' : '1px solid rgba(255, 149, 0, 0.35)',
                      background: inStock ? 'rgba(52, 199, 89, 0.1)' : 'rgba(255, 149, 0, 0.1)',
                      color: inStock ? theme.statusGreen : theme.statusOrange,
                    }}
                  >
                    {inStock ? 'In Stock' : 'Sold Out'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        products: prev.products.map((item) =>
                          item.id === p.id ? { ...item, visible: !visible } : item
                        ),
                      }))
                    }
                    style={{
                      padding: '4px 10px',
                      borderRadius: 980,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: `1px solid ${theme.border}`,
                      background: theme.canvas,
                      color: theme.textSecondary,
                    }}
                  >
                    {visible ? 'Visible' : 'Hidden'}
                  </button>

                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMoveProduct(idx, -1)}
                    title="Move up"
                    style={{
                      padding: '4px 8px',
                      borderRadius: 6,
                      border: `1px solid ${theme.border}`,
                      background: theme.canvas,
                      color: theme.textSecondary,
                      fontSize: 11,
                      cursor: idx === 0 ? 'not-allowed' : 'pointer',
                      opacity: idx === 0 ? 0.4 : 1,
                    }}
                  >
                    Up
                  </button>
                  <button
                    type="button"
                    disabled={idx === draftConfig.products.length - 1}
                    onClick={() => handleMoveProduct(idx, 1)}
                    title="Move down"
                    style={{
                      padding: '4px 8px',
                      borderRadius: 6,
                      border: `1px solid ${theme.border}`,
                      background: theme.canvas,
                      color: theme.textSecondary,
                      fontSize: 11,
                      cursor: idx === draftConfig.products.length - 1 ? 'not-allowed' : 'pointer',
                      opacity: idx === draftConfig.products.length - 1 ? 0.4 : 1,
                    }}
                  >
                    Down
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsNewProduct(false);
                      setEditingProduct(createDraftFromProduct(p, draftConfig.colors));
                    }}
                    style={{
                      padding: '5px 12px',
                      borderRadius: 980,
                      fontSize: 11.5,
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
                    onClick={() => handleDeleteProduct(p)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 980,
                      fontSize: 11.5,
                      fontWeight: 500,
                      background: 'rgba(255, 59, 48, 0.08)',
                      color: theme.statusRed,
                      border: '1px solid rgba(255, 59, 48, 0.25)',
                      cursor: 'pointer',
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Store Color Palette & Page Headings (Collapsible) */}
      <div style={{
        background: theme.surface,
        borderRadius: 12,
        border: `1px solid ${theme.border}`,
        padding: '16px 20px',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: theme.text }}>
              Store Color Palette & Headings
            </div>
            <div style={{ fontSize: 11.5, color: theme.textSecondary }}>
              Manage filament swatches ({draftConfig.colors.length}) and customize store page & landing text.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPaletteCard((v) => !v)}
            style={pillBtn(showPaletteCard)}
          >
            {showPaletteCard ? 'Hide Options' : 'Customize Palette & Copy'}
          </button>
        </div>

        {showPaletteCard && (
          <div style={{ marginTop: 18, paddingTop: 16, borderTop: `1px solid ${theme.borderSubtle}`, display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Store Colors */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: theme.text }}>Store Filament Swatches</div>
                <button
                  type="button"
                  onClick={handleSyncWorkshopColors}
                  style={{
                    padding: '4px 11px',
                    borderRadius: 980,
                    fontSize: 11.5,
                    fontWeight: 600,
                    background: theme.buttonSecondaryBg,
                    color: theme.text,
                    border: `1px solid ${theme.border}`,
                    cursor: 'pointer',
                  }}
                >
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
                        style={{ background: 'transparent', border: 'none', color: theme.textTertiary, cursor: 'pointer', fontSize: 14, lineHeight: 1 }}
                        title={`Remove ${c.name}`}
                      >
                        ×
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
                  style={{ width: 34, height: 32, border: `1px solid ${theme.border}`, borderRadius: 6, background: theme.canvas, cursor: 'pointer' }}
                />
                <input
                  type="text"
                  placeholder="New color name (e.g. Silk Gold)"
                  value={newColorName}
                  onChange={(e) => setNewColorName(e.target.value)}
                  style={{ ...inputStyle, maxWidth: 220 }}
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
                    padding: '7px 14px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    background: theme.buttonPrimaryBg,
                    color: theme.buttonPrimaryText,
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  + Add Store Color
                </button>
              </div>
            </div>

            {/* Headings & Entry Copy */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, marginBottom: 4 }}>
                  Store Page Title
                </label>
                <input
                  type="text"
                  value={draftConfig.settings.store_title || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, store_title: e.target.value },
                    }))
                  }
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, marginBottom: 4 }}>
                  Store Page Subtitle
                </label>
                <input
                  type="text"
                  value={draftConfig.settings.store_subtitle || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, store_subtitle: e.target.value },
                    }))
                  }
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, marginBottom: 4 }}>
                  Homepage Store Card Title
                </label>
                <input
                  type="text"
                  value={draftConfig.settings.entry_store_title || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, entry_store_title: e.target.value },
                    }))
                  }
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, marginBottom: 4 }}>
                  Homepage Store Card Description
                </label>
                <input
                  type="text"
                  value={draftConfig.settings.entry_store_desc || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, entry_store_desc: e.target.value },
                    }))
                  }
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, marginBottom: 4 }}>
                  Homepage Custom Card Title
                </label>
                <input
                  type="text"
                  value={draftConfig.settings.entry_custom_title || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, entry_custom_title: e.target.value },
                    }))
                  }
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, marginBottom: 4 }}>
                  Homepage Custom Card Description
                </label>
                <input
                  type="text"
                  value={draftConfig.settings.entry_custom_desc || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, entry_custom_desc: e.target.value },
                    }))
                  }
                  style={inputStyle}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      {editingProduct && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10002,
            background: 'rgba(0, 0, 0, 0.58)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setEditingProduct(null)}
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
              maxWidth: 680,
              maxHeight: '90vh',
              overflowY: 'auto',
              background: theme.surface,
              color: theme.text,
              border: `1px solid ${theme.border}`,
              borderRadius: 16,
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              boxShadow: isAppleDark ? '0 24px 60px rgba(0,0,0,0.65)' : '0 20px 50px rgba(0,0,0,0.18)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                {isNewProduct ? 'Add Store Product' : `Edit ${editingProduct.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                style={{
                  background: 'transparent',
                  border: `1px solid ${theme.border}`,
                  color: theme.textSecondary,
                  borderRadius: 980,
                  padding: '4px 12px',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>

            {/* Basic Details */}
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, marginBottom: 4 }}>
                  Product Name
                </label>
                <input
                  type="text"
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g. Custom Keychain"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, marginBottom: 4 }}>
                  Base Price (EGP)
                </label>
                <MathNumberInput
                  precision={0}
                  commitOnEnter={true}
                  value={editingProduct.price}
                  onValueChange={(val) => setEditingProduct((prev) => ({ ...prev, price: Number(val) || 0 }))}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, marginBottom: 4 }}>
                  Badge (optional)
                </label>
                <input
                  type="text"
                  value={editingProduct.badge}
                  onChange={(e) => setEditingProduct((prev) => ({ ...prev, badge: e.target.value }))}
                  placeholder="e.g. Popular"
                  style={inputStyle}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: theme.textSecondary, marginBottom: 4 }}>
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

            {/* Photos Manager */}
            <div style={{ padding: 14, borderRadius: 10, background: theme.canvas, border: `1px solid ${theme.border}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>Photos</div>
                <label style={{
                  padding: '5px 12px',
                  borderRadius: 980,
                  fontSize: 11.5,
                  fontWeight: 600,
                  background: theme.buttonPrimaryBg,
                  color: theme.buttonPrimaryText,
                  cursor: uploadingPhoto ? 'wait' : 'pointer',
                }}>
                  {uploadingPhoto ? 'Uploading...' : 'Upload Photo(s)'}
                  <input type="file" accept="image/*" multiple onChange={handleUploadPhotos} style={{ display: 'none' }} disabled={uploadingPhoto} />
                </label>
              </div>

              {editingProduct.photoFiles.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
                  {editingProduct.photoFiles.map((file, idx) => {
                    const url = /^https?:\/\//.test(file) ? file : resolveAsset(file);
                    return (
                      <div key={file + idx} style={{
                        width: 96,
                        borderRadius: 8,
                        border: `1px solid ${theme.border}`,
                        overflow: 'hidden',
                        background: theme.surface,
                        display: 'flex',
                        flexDirection: 'column',
                      }}>
                        <img src={url} alt="" style={{ width: '100%', height: 70, objectFit: 'cover' }} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: 4, gap: 4 }}>
                          {idx > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingProduct((prev) => {
                                  const next = [...prev.photoFiles];
                                  const [picked] = next.splice(idx, 1);
                                  next.unshift(picked);
                                  return { ...prev, photoFiles: next };
                                })
                              }
                              style={{ fontSize: 10, padding: '2px 5px', borderRadius: 4, border: `1px solid ${theme.border}`, background: 'transparent', color: theme.text, cursor: 'pointer' }}
                            >
                              First
                            </button>
                          ) : (
                            <span style={{ fontSize: 10, color: theme.statusGreen, fontWeight: 600 }}>Cover</span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setEditingProduct((prev) => ({
                                ...prev,
                                photoFiles: prev.photoFiles.filter((_, i) => i !== idx),
                              }))
                            }
                            style={{ fontSize: 10, padding: '2px 5px', borderRadius: 4, border: 'none', background: 'rgba(255,59,48,0.12)', color: theme.statusRed, cursor: 'pointer' }}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="text"
                  value={photoUrlInput}
                  onChange={(e) => setPhotoUrlInput(e.target.value)}
                  placeholder="Or paste photo URL / local path (e.g. store/my-item/photo-1.webp)"
                  style={{ ...inputStyle, flex: 1, minWidth: 220 }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const u = photoUrlInput.trim();
                    if (!u) return;
                    setEditingProduct((prev) => ({
                      ...prev,
                      photoFiles: [...prev.photoFiles, u],
                    }));
                    setPhotoUrlInput('');
                  }}
                  style={pillBtn(false)}
                >
                  Add URL
                </button>
              </div>

              {editingProduct.hasBuiltInRenders && (
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12, color: theme.textSecondary, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={editingProduct.useBuiltInRenders !== false}
                    onChange={(e) => setEditingProduct((prev) => ({ ...prev, useBuiltInRenders: e.target.checked }))}
                  />
                  Include interactive 3D color preview slides
                </label>
              )}
            </div>

            {/* Colors / Styles Mode */}
            <div style={{ padding: 14, borderRadius: 10, background: theme.canvas, border: `1px solid ${theme.border}` }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>Color & Style Options</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                {[
                  { id: 'single', label: 'Single Color' },
                  { id: 'parts', label: 'Two-Part / Multi-Part Colors' },
                  { id: 'styles', label: 'Named Styles with Prices' },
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
                <div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 8, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={editingProduct.useAllPaletteColors}
                      onChange={(e) => setEditingProduct((prev) => ({ ...prev, useAllPaletteColors: e.target.checked }))}
                    />
                    Offer all Store palette colors
                  </label>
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
                            <span style={{ width: 10, height: 10, borderRadius: '50%', background: c.hex, border: '1px solid rgba(255,255,255,0.3)' }} />
                            {c.name}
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
                    <div key={pIdx} style={{ padding: 10, borderRadius: 8, background: theme.surface, border: `1px solid ${theme.border}` }}>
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
                            style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: 'rgba(255,59,48,0.1)', color: theme.statusRed, fontSize: 11.5, cursor: 'pointer' }}
                          >
                            Remove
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
                              style={{ ...pillBtn(active), padding: '3px 9px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 5 }}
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
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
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
                        style={{ ...inputStyle, width: 95 }}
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
                          style={{ border: 'none', background: 'rgba(255,59,48,0.1)', color: theme.statusRed, borderRadius: 6, padding: '6px 9px', fontSize: 11, cursor: 'pointer' }}
                        >
                          Remove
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

            {/* Sizes / Choice Buttons (Optional) */}
            <div style={{ padding: 14, borderRadius: 10, background: theme.canvas, border: `1px solid ${theme.border}` }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={editingProduct.hasChoices}
                  onChange={(e) => setEditingProduct((prev) => ({ ...prev, hasChoices: e.target.checked }))}
                />
                Add size or variant buttons
              </label>

              {editingProduct.hasChoices && (
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    type="text"
                    value={editingProduct.choiceLabel}
                    onChange={(e) => setEditingProduct((prev) => ({ ...prev, choiceLabel: e.target.value }))}
                    placeholder="Group label (e.g. Size, Magazine)"
                    style={{ ...inputStyle, maxWidth: 220 }}
                  />
                  {editingProduct.choicesList.map((ch, cIdx) => (
                    <div key={cIdx} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        type="radio"
                        name="choiceDefault"
                        checked={editingProduct.choiceDefault === cIdx}
                        onChange={() => setEditingProduct((prev) => ({ ...prev, choiceDefault: cIdx }))}
                        title="Default selected"
                      />
                      <input
                        type="text"
                        value={ch.label}
                        placeholder="Choice label (e.g. Standard)"
                        onChange={(e) =>
                          setEditingProduct((prev) => ({
                            ...prev,
                            choicesList: prev.choicesList.map((item, i) => (i === cIdx ? { ...item, label: e.target.value } : item)),
                          }))
                        }
                        style={{ ...inputStyle, flex: 1, minWidth: 140 }}
                      />
                      <input
                        type="number"
                        value={ch.price}
                        placeholder="Optional price EGP"
                        onChange={(e) =>
                          setEditingProduct((prev) => ({
                            ...prev,
                            choicesList: prev.choicesList.map((item, i) => (i === cIdx ? { ...item, price: e.target.value } : item)),
                          }))
                        }
                        style={{ ...inputStyle, width: 130 }}
                      />
                      {editingProduct.choicesList.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingProduct((prev) => ({
                              ...prev,
                              choicesList: prev.choicesList.filter((_, i) => i !== cIdx),
                            }))
                          }
                          style={{ border: 'none', background: 'rgba(255,59,48,0.1)', color: theme.statusRed, borderRadius: 6, padding: '6px 9px', fontSize: 11, cursor: 'pointer' }}
                        >
                          Remove
                        </button>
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

            {/* Customer Text / Link Prompt (Optional) */}
            <div style={{ padding: 14, borderRadius: 10, background: theme.canvas, border: `1px solid ${theme.border}` }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={editingProduct.hasTextPrompt}
                  onChange={(e) => setEditingProduct((prev) => ({ ...prev, hasTextPrompt: e.target.checked }))}
                />
                Ask customer for custom text or link
              </label>

              {editingProduct.hasTextPrompt && (
                <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, color: theme.textSecondary, marginBottom: 4 }}>Field Label</label>
                    <input
                      type="text"
                      value={editingProduct.textLabel}
                      onChange={(e) => setEditingProduct((prev) => ({ ...prev, textLabel: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, color: theme.textSecondary, marginBottom: 4 }}>Placeholder</label>
                    <input
                      type="text"
                      value={editingProduct.textPlaceholder}
                      onChange={(e) => setEditingProduct((prev) => ({ ...prev, textPlaceholder: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, color: theme.textSecondary, marginBottom: 4 }}>Input Type</label>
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
                    <label style={{ display: 'block', fontSize: 11, color: theme.textSecondary, marginBottom: 4 }}>Max Length</label>
                    <input
                      type="number"
                      value={editingProduct.textMaxLength}
                      onChange={(e) => setEditingProduct((prev) => ({ ...prev, textMaxLength: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={editingProduct.textRequired}
                      onChange={(e) => setEditingProduct((prev) => ({ ...prev, textRequired: e.target.checked }))}
                    />
                    Required field
                  </label>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 6 }}>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                style={{ padding: '8px 16px', borderRadius: 980, border: `1px solid ${theme.border}`, background: 'transparent', color: theme.textSecondary, fontSize: 12.5, cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                style={{ padding: '8px 20px', borderRadius: 980, border: 'none', background: theme.buttonPrimaryBg, color: theme.buttonPrimaryText, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
              >
                {isNewProduct ? 'Add to Store' : 'Apply Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
