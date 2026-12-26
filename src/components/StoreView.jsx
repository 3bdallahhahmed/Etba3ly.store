import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import DEFAULT_STORE_PRODUCTS, {
  DEFAULT_STORE_COLORS,
  DEFAULT_STORE_SETTINGS,
} from '../data/storeProducts';
import ProductArt from './ProductArt';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import './store.css';

const formatPrice = (value) => `${Number(value || 0).toLocaleString('en-US')} EGP`;
const formatNumber = (value) => Number(value || 0).toLocaleString('en-US');

const resolveColor = (entry, palette = DEFAULT_STORE_COLORS) => {
  if (entry && typeof entry === 'object' && entry.name) {
    return entry;
  }
  const target = String(entry || '').toLowerCase().trim();
  const fromPalette = palette.find((c) => c.name.toLowerCase() === target);
  if (fromPalette) return fromPalette;
  const fromDefaults = DEFAULT_STORE_COLORS.find((c) => c.name.toLowerCase() === target);
  return fromDefaults || null;
};

function productColors(product, palette = DEFAULT_STORE_COLORS) {
  if (!Array.isArray(product.colors) || product.colors.length === 0) {
    return palette.length ? palette : DEFAULT_STORE_COLORS;
  }
  const list = product.colors.map((c) => resolveColor(c, palette)).filter(Boolean);
  return list.length ? list : (palette.length ? palette : DEFAULT_STORE_COLORS);
}

function productParts(product, palette = DEFAULT_STORE_COLORS) {
  if (!Array.isArray(product.parts) || product.parts.length === 0) return null;
  return product.parts.map((part) => {
    const colors = (part.colors || []).map((c) => resolveColor(c, palette)).filter(Boolean);
    return {
      ...part,
      colors: colors.length ? colors : (palette.length ? palette : DEFAULT_STORE_COLORS),
    };
  });
}

const choiceLabel = (ch) => (typeof ch === 'object' ? ch.label : ch);
const defaultChoice = (o) => (o.choices || [])[Number.isInteger(o.default) ? o.default : 0];

function previewColor(parts, picked) {
  const first = picked[parts[0].key];
  const second = parts[1] ? picked[parts[1].key] : null;
  return {
    name: parts.map((p) => picked[p.key].name).join(' / '),
    hex: first.hex,
    hex2: second ? second.hex : undefined,
  };
}

function priceFor(product, color, values = {}) {
  for (const o of product.options || []) {
    if (o.type !== 'choice') continue;
    const label = values[o.key] || choiceLabel(defaultChoice(o));
    const ch = (o.choices || []).find((c) => choiceLabel(c) === label);
    if (ch && typeof ch === 'object' && Number.isFinite(Number(ch.price))) {
      return Number(ch.price);
    }
  }
  if (color && Number.isFinite(Number(color.price))) {
    return Number(color.price);
  }
  return Number(product.price) || 0;
}

function allPrices(product, colors) {
  const list = colors.map((c) => priceFor(product, c));
  for (const o of product.options || []) {
    if (o.type !== 'choice') continue;
    for (const ch of o.choices || []) {
      if (typeof ch === 'object' && Number.isFinite(Number(ch.price))) {
        list.push(Number(ch.price));
      }
    }
  }
  return list.length ? list : [Number(product.price) || 0];
}

const SPOTIFY_OR_TEXT_RE = /^(https?:\/\/)?(open\.spotify\.com\/|spotify\.link\/|spotify:)/i;

function optionError(o, value) {
  const v = String(value || '').trim();
  if (o.required && !v) return 'Please fill in this field.';
  if (o.type === 'spotify' && v && !SPOTIFY_OR_TEXT_RE.test(v)) {
    return 'Enter a valid Spotify link.';
  }
  return '';
}

const isValidPhone = (raw) => /^01[0125]\d{8}$/.test(String(raw || '').replace(/[\s\-()]/g, ''));

const colorSlug = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function hasAllRenderLayers(renders, layerColors, fallbackColor) {
  if (!renders || !Array.isArray(renders.views) || renders.views.length === 0) return false;
  const layers = renders.layers || ['body'];
  const map = renders.renderedColors;
  if (!map || typeof map !== 'object') return false;
  return layers.every((layer) => {
    const allowed = map[layer];
    if (!Array.isArray(allowed) || allowed.length === 0) return false;
    const chosen = layerColors[layer] || fallbackColor;
    return allowed.includes(colorSlug(chosen?.name));
  });
}

function buildColorSlides(product, color, resolve, layerColors, hasPhotos) {
  const r = product.renders;
  if (hasAllRenderLayers(r, layerColors, color)) {
    return r.views.map((view) => ({
      kind: 'layers',
      label: view.label || view.id,
      srcs: [
        resolve(`${r.dir}/${view.id}-shadow.webp`),
        ...(r.fixed || []).map((f) => resolve(`${r.dir}/${view.id}-${f}.webp`)),
        ...(r.layers || ['body']).map((layer) => {
          const c = layerColors[layer] || color;
          return resolve(`${r.dir}/${view.id}-${layer}-${colorSlug(c.name)}.webp`);
        }),
      ],
    }));
  }

  const byColor = product.imagesByColor && product.imagesByColor[color.name];
  if (Array.isArray(byColor) && byColor.length) {
    return byColor.map((p, i) => ({
      kind: 'img',
      src: resolve(p),
      tint: false,
      label: `Photo ${i + 1}`,
    }));
  }

  if (Array.isArray(product.images) && product.images.length) {
    return product.images.map((p, i) => ({
      kind: 'img',
      src: resolve(p),
      tint: true,
      label: `Photo ${i + 1}`,
    }));
  }

  if (hasPhotos) {
    return [];
  }

  return [{ kind: 'art', label: 'Preview' }];
}

function buildSlides(product, color, resolveAsset, layerColors = {}) {
  const resolve = (p) => (/^https?:\/\//.test(p) ? p : resolveAsset(p));
  const ph = product.photos;
  const photoFiles = ph && Array.isArray(ph.files) ? ph.files.filter(Boolean) : [];
  const photoSlides = photoFiles.map((f, i) => ({
    kind: 'img',
    src: resolve(f),
    tint: false,
    photo: true,
    credit: ph.credit,
    label: `Photo ${i + 1}`,
  }));

  const colorSlides = buildColorSlides(product, color, resolve, layerColors, photoSlides.length > 0);
  return [...photoSlides, ...colorSlides];
}

function Slide({ slide, product, color, large }) {
  const [broken, setBroken] = useState(false);

  if (slide.kind === 'layers' && !broken) {
    return (
      <div className="store-render" role="img" aria-label={`${product.name} in ${color.name}, ${slide.label}`}>
        {slide.srcs.map((src, i) => (
          <img
            key={src + i}
            src={src}
            alt=""
            aria-hidden="true"
            draggable="false"
            loading={large ? 'eager' : 'lazy'}
            decoding="async"
            onError={() => setBroken(true)}
          />
        ))}
      </div>
    );
  }

  if (slide.kind === 'img' && slide.photo && !broken) {
    return (
      <div className="store-photo">
        <img
          src={slide.src}
          alt={`${product.name}, ${slide.label}`}
          loading={large ? 'eager' : 'lazy'}
          decoding="async"
          draggable="false"
          onError={() => setBroken(true)}
        />
        {large && slide.credit && <span className="store-photo-credit">Photo: {slide.credit}</span>}
      </div>
    );
  }

  if (slide.kind === 'img' && !broken) {
    const mask = `url("${slide.src}")`;
    return (
      <div className="store-tint">
        <img
          src={slide.src}
          alt={`${product.name} in ${color.name}, ${slide.label}`}
          loading="lazy"
          decoding="async"
          draggable="false"
          onError={() => setBroken(true)}
        />
        {slide.tint && (
          <div
            className="store-tint-layer"
            aria-hidden="true"
            style={{ backgroundColor: color.hex, WebkitMaskImage: mask, maskImage: mask }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="store-art-view" role="img" aria-label={`${product.name} in ${color.name}`}>
      <ProductArt art={product.art} size={large ? 164 : 108} color={color.hex} color2={color.hex2} />
    </div>
  );
}

const Chevron = ({ dir }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {dir === 'left' ? <path d="M15 6l-6 6 6 6" /> : <path d="M9 6l6 6-6 6" />}
  </svg>
);

function Carousel({ slides, product, color }) {
  const trackRef = useRef(null);
  const [index, setIndex] = useState(0);
  const firstColorSlide = slides.findIndex((s) => !s.photo);
  const colorKey = color.name;
  const lastColor = useRef(colorKey);

  useEffect(() => {
    if (lastColor.current === colorKey) return;
    lastColor.current = colorKey;
    const el = trackRef.current;
    if (el && firstColorSlide > 0 && slides[index] && slides[index].photo) {
      el.scrollTo({ left: firstColorSlide * el.clientWidth, behavior: 'smooth' });
    }
  }, [colorKey, firstColorSlide, index, slides]);

  const goTo = useCallback((i) => {
    const el = trackRef.current;
    if (!el) return;
    const next = Math.max(0, Math.min(slides.length - 1, i));
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
  }, [slides.length]);

  const onScroll = () => {
    const el = trackRef.current;
    if (!el || !el.clientWidth) return;
    setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(index - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); goTo(index + 1); }
  };

  return (
    <div className="store-gallery-wrap">
      <div className="store-carousel" aria-roledescription="carousel" aria-label={`${product.name} photos`}>
        <div className="store-carousel-track" ref={trackRef} onScroll={onScroll} tabIndex={0} onKeyDown={onKeyDown}>
          {slides.map((s, i) => {
            const slideKey = s.kind === 'layers' ? s.srcs.join('|') : (s.src || `art-${i}`);
            return (
              <div className="store-carousel-slide" key={i} aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`}>
                <Slide key={slideKey} slide={s} product={product} color={color} large />
              </div>
            );
          })}
        </div>
        {slides.length > 1 && (
          <>
            <button type="button" className="store-carousel-arrow left" onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Previous photo">
              <Chevron dir="left" />
            </button>
            <button type="button" className="store-carousel-arrow right" onClick={() => goTo(index + 1)} disabled={index === slides.length - 1} aria-label="Next photo">
              <Chevron dir="right" />
            </button>
          </>
        )}
      </div>

      {slides.length > 1 && (
        <div className="store-thumbs" role="tablist" aria-label="Product views">
          {slides.map((s, i) => {
            const thumbKey = s.kind === 'layers' ? s.srcs.join('|') : (s.src || `art-${i}`);
            return (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`Show ${s.label}`}
                title={s.label}
                className={`store-thumb ${i === index ? 'active' : ''}`}
                onClick={() => goTo(i)}
              >
                {s.kind === 'layers' ? (
                  <span className="store-thumb-layers">
                    {s.srcs.map((src, li) => (
                      <img key={src + li} src={src} alt="" aria-hidden="true" loading="lazy" decoding="async" />
                    ))}
                  </span>
                ) : s.kind === 'img' ? (
                  <img key={thumbKey} src={s.src} alt="" aria-hidden="true" loading="lazy" decoding="async" />
                ) : (
                  <ProductArt art={product.art} size={32} color={color.hex} color2={color.hex2} />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ColorPicker({ colors, value, onChange, label = 'Color' }) {
  return (
    <div className="store-colors">
      <div className="store-colors-label">{label} <strong>{value.name}</strong></div>
      <div className="store-swatches" role="radiogroup" aria-label={label}>
        {colors.map((c) => (
          <button
            key={c.name}
            type="button"
            role="radio"
            aria-checked={c.name === value.name}
            aria-label={c.name}
            title={c.name}
            className={`store-swatch ${c.name === value.name ? 'selected' : ''}`}
            onClick={() => onChange(c)}
          >
            <span style={{ background: c.hex2 ? `linear-gradient(180deg, ${c.hex} 0 50%, ${c.hex2} 50% 100%)` : c.hex }} />
          </button>
        ))}
      </div>
    </div>
  );
}

function ProductModal({
  product,
  palette,
  onClose,
  whatsappNumber,
  resolveAsset,
  onSubmitStoreOrder,
  onTrackOrder,
  copyToClipboard,
}) {
  const colors = useMemo(() => productColors(product, palette), [product, palette]);
  const parts = useMemo(() => productParts(product, palette), [product, palette]);
  const [singleColor, setColor] = useState(colors[0]);
  const [partColors, setPartColors] = useState(() =>
    parts ? Object.fromEntries(parts.map((p) => [p.key, p.colors[0]])) : {}
  );
  const color = parts ? previewColor(parts, partColors) : singleColor;
  const [qty, setQty] = useState(1);
  const [values, setValues] = useState({});
  const [touched, setTouched] = useState(false);

  const savedUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('jp_user_info') || '{}');
    } catch {
      return {};
    }
  }, []);

  const [customerName, setCustomerName] = useState(savedUser.name || '');
  const [customerPhone, setCustomerPhone] = useState(savedUser.phone || '');
  const [deliveryMode, setDeliveryMode] = useState('pickup');
  const [customerNote, setCustomerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const layerColors = useMemo(
    () => (parts ? partColors : { body: singleColor }),
    [parts, partColors, singleColor]
  );

  const slides = useMemo(
    () => buildSlides(product, color, resolveAsset, layerColors),
    [product, color, resolveAsset, layerColors]
  );

  const options = product.options || [];
  const invalidOptions = options.filter((o) => optionError(o, values[o.key]));
  const unitPrice = priceFor(product, color, values);
  const total = unitPrice * qty;
  const isSoldOut = product.in_stock === false;

  const selectedOptionLines = options
    .map((o) => [o, o.type === 'choice' ? (values[o.key] || choiceLabel(defaultChoice(o))) : values[o.key]])
    .filter(([, v]) => String(v || '').trim())
    .map(([o, v]) => `${o.label}: ${String(v).trim()}`);

  const colorSummary = parts
    ? parts.map((p) => `${p.label}: ${partColors[p.key].name}`).join(', ')
    : color.name;

  const whatsappMessage = [
    "Hello Etba3ly! I'd like to order from the store:",
    `${product.name} x${qty} (${formatPrice(unitPrice)} each)`,
    ...(parts
      ? parts.map((p) => `${p.label}: ${partColors[p.key].name}`)
      : [`${product.colorLabel || 'Color'}: ${color.name}`]),
    ...selectedOptionLines,
    `Fulfillment: ${deliveryMode === 'shipping' ? 'Nationwide Shipping' : 'Campus Pickup'}`,
    ...(customerNote.trim() ? [`Note: ${customerNote.trim()}`] : []),
    `Total: ${formatPrice(total)}`,
  ].join('\n');

  const hasWhatsapp = Boolean(String(whatsappNumber || '').trim());

  const handleWhatsAppClick = (e) => {
    if (isSoldOut || invalidOptions.length > 0) {
      e.preventDefault();
      setTouched(true);
    }
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (isSoldOut || submitting) return;
    setTouched(true);
    setSubmitError('');

    if (invalidOptions.length > 0) {
      setSubmitError('Please complete the required product details above.');
      return;
    }
    if (!customerName.trim()) {
      setSubmitError('Please enter your name.');
      return;
    }
    if (!isValidPhone(customerPhone)) {
      setSubmitError('Enter a valid Egyptian phone number (01xxxxxxxxx).');
      return;
    }

    if (typeof onSubmitStoreOrder !== 'function') {
      setSubmitError('Order submission is unavailable right now.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onSubmitStoreOrder({
        product,
        qty,
        unitPrice,
        total,
        colorSummary,
        optionLines: selectedOptionLines,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryMode,
        customerNote: customerNote.trim(),
      });
      if (result && result.ok) {
        setConfirmedOrder(result);
      } else {
        setSubmitError(result?.error || 'Could not place order. Please try again.');
      }
    } catch (err) {
      setSubmitError(err?.message || 'Could not place order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCode = async () => {
    if (!confirmedOrder?.trackingCode) return;
    if (typeof copyToClipboard === 'function') {
      await copyToClipboard(confirmedOrder.trackingCode);
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(confirmedOrder.trackingCode);
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  return createPortal(
    <div className="modal-overlay store-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="store-modal-title">
      <div className="modal-content store-modal" onClick={(e) => e.stopPropagation()}>
        <button className="store-modal-close" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>

        {confirmedOrder ? (
          <div className="store-confirmed">
            <div className="store-confirmed-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <h2 id="store-modal-title">Order Received</h2>
            <p>
              {product.name} x{qty} ({formatPrice(total)}) is queued for printing.
            </p>
            <div className="store-tracking-box">
              <span>Tracking Code</span>
              <button type="button" onClick={handleCopyCode} title="Copy tracking code">
                <strong>{confirmedOrder.trackingCode}</strong>
                <span>{copiedCode ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="store-confirmed-actions">
              {typeof onTrackOrder === 'function' && (
                <button
                  type="button"
                  className="btn btn-accent store-order-btn"
                  onClick={() => {
                    onClose();
                    onTrackOrder(confirmedOrder.trackingCode);
                  }}
                >
                  Track Order
                </button>
              )}
              {hasWhatsapp && (
                <a
                  className="btn btn-glass store-order-btn"
                  href={buildWhatsAppUrl(
                    whatsappNumber,
                    `Hello Etba3ly! I just placed store order ${confirmedOrder.trackingCode}:\n${product.name} x${qty} (${formatPrice(total)})\n${colorSummary}`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Message on WhatsApp
                </a>
              )}
              <button type="button" className="btn btn-glass store-order-btn" onClick={onClose}>
                Continue Browsing
              </button>
            </div>
          </div>
        ) : (
          <>
            <Carousel key={product.id} slides={slides} product={product} color={color} />

            <div className="store-modal-head">
              <div>
                <h2 id="store-modal-title">{product.name}</h2>
                <div className="store-modal-price">{formatPrice(unitPrice)}</div>
              </div>
              {isSoldOut && <span className="store-soldout-pill">Sold Out</span>}
            </div>
            <p>{product.description}</p>

            {parts ? (
              parts.map((p) => (
                <ColorPicker
                  key={p.key}
                  colors={p.colors}
                  value={partColors[p.key]}
                  label={p.label}
                  onChange={(c) => setPartColors((prev) => ({ ...prev, [p.key]: c }))}
                />
              ))
            ) : (
              <ColorPicker
                colors={colors}
                value={color}
                onChange={setColor}
                label={product.colorLabel || 'Color'}
              />
            )}

            {options.map((o) => {
              if (o.type === 'choice' && Array.isArray(o.choices)) {
                const current = values[o.key] || choiceLabel(defaultChoice(o));
                return (
                  <div key={o.key} className="store-field">
                    <span>{o.label}</span>
                    <div className="store-choices" role="radiogroup" aria-label={o.label}>
                      {o.choices.map((ch) => {
                        const lbl = choiceLabel(ch);
                        const price = typeof ch === 'object' && Number.isFinite(Number(ch.price)) ? Number(ch.price) : null;
                        return (
                          <button
                            key={lbl}
                            type="button"
                            role="radio"
                            aria-checked={lbl === current}
                            className={lbl === current ? 'selected' : ''}
                            onClick={() => setValues((v) => ({ ...v, [o.key]: lbl }))}
                          >
                            <span>{lbl}</span>
                            {price !== null && <small>{formatPrice(price)}</small>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              }
              const error = touched ? optionError(o, values[o.key]) : '';
              return (
                <label key={o.key} className="store-field">
                  <span>{o.label}{o.required ? '' : ' (optional)'}</span>
                  <input
                    type={o.type === 'spotify' ? 'url' : 'text'}
                    inputMode={o.type === 'spotify' ? 'url' : undefined}
                    value={values[o.key] || ''}
                    maxLength={o.maxLength}
                    placeholder={o.placeholder}
                    aria-invalid={Boolean(error)}
                    className={error ? 'store-input-error' : ''}
                    onChange={(e) => setValues((v) => ({ ...v, [o.key]: e.target.value }))}
                  />
                  {error && <small className="store-error">{error}</small>}
                </label>
              );
            })}

            <div className="store-qty-row">
              <span>Quantity</span>
              <div className="store-stepper">
                <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease quantity" disabled={qty <= 1}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 12h14" /></svg>
                </button>
                <span aria-live="polite">{qty}</span>
                <button type="button" onClick={() => setQty((q) => Math.min(50, q + 1))} aria-label="Increase quantity">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                </button>
              </div>
            </div>

            <form className="store-checkout-form" onSubmit={handlePlaceOrder} noValidate>
              <div className="store-checkout-grid">
                <label className="store-field">
                  <span>Your Name</span>
                  <input
                    type="text"
                    value={customerName}
                    placeholder="Full name"
                    onChange={(e) => setCustomerName(e.target.value)}
                    disabled={isSoldOut}
                  />
                </label>
                <label className="store-field">
                  <span>Phone / WhatsApp</span>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={customerPhone}
                    placeholder="01xxxxxxxxx"
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    disabled={isSoldOut}
                  />
                </label>
              </div>

              <div className="store-field">
                <span>Fulfillment</span>
                <div className="store-delivery-toggle" role="radiogroup" aria-label="Fulfillment">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={deliveryMode === 'pickup'}
                    className={deliveryMode === 'pickup' ? 'selected' : ''}
                    onClick={() => setDeliveryMode('pickup')}
                    disabled={isSoldOut}
                  >
                    Campus Pickup
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={deliveryMode === 'shipping'}
                    className={deliveryMode === 'shipping' ? 'selected' : ''}
                    onClick={() => setDeliveryMode('shipping')}
                    disabled={isSoldOut}
                  >
                    Nationwide Shipping
                  </button>
                </div>
              </div>

              <label className="store-field">
                <span>Order Note (optional)</span>
                <input
                  type="text"
                  value={customerNote}
                  maxLength={160}
                  placeholder="Dorm / pickup time / special request"
                  onChange={(e) => setCustomerNote(e.target.value)}
                  disabled={isSoldOut}
                />
              </label>

              {submitError && <div className="store-error" role="alert" style={{ marginBottom: 10 }}>{submitError}</div>}

              <div className="store-total-row">
                <span>Total</span>
                <strong>{formatPrice(total)}</strong>
              </div>

              <button
                type="submit"
                className="btn btn-accent store-order-btn"
                disabled={isSoldOut || submitting}
              >
                {isSoldOut
                  ? 'Currently Sold Out'
                  : submitting
                    ? 'Placing Order...'
                    : `Place Order — ${formatPrice(total)}`}
              </button>

              {hasWhatsapp && !isSoldOut && (
                <a
                  className="btn btn-glass store-order-btn store-wa-secondary"
                  href={buildWhatsAppUrl(whatsappNumber, whatsappMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleWhatsAppClick}
                >
                  Order via WhatsApp Instead
                </a>
              )}
            </form>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}

/**
 * Ready-made products catalog view. Customizable from Admin -> Store.
 */
export default function StoreView({
  onGoHome,
  onCustomOrder,
  onTrackOrder,
  onSubmitStoreOrder,
  copyToClipboard,
  whatsappNumber,
  resolveAsset = (p) => p,
  storeConfig = null,
  products = DEFAULT_STORE_PRODUCTS,
}) {
  const [active, setActive] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const settings = storeConfig?.settings || DEFAULT_STORE_SETTINGS;
  const palette = storeConfig?.colors || DEFAULT_STORE_COLORS;
  const sourceProducts = storeConfig?.products || products;

  const items = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (sourceProducts || [])
      .filter((p) => p && p.id && p.name && p.visible !== false)
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          String(p.description || '').toLowerCase().includes(q) ||
          String(p.badge || '').toLowerCase().includes(q)
        );
      });
  }, [sourceProducts, searchQuery]);

  const totalVisibleCount = useMemo(
    () => (sourceProducts || []).filter((p) => p && p.id && p.name && p.visible !== false).length,
    [sourceProducts]
  );

  const close = useCallback(() => setActive(null), []);

  return (
    <section className="store-section animate-in">
      <div className="store-header">
        <h1>{settings.store_title || DEFAULT_STORE_SETTINGS.store_title}</h1>
        <p>{settings.store_subtitle || DEFAULT_STORE_SETTINGS.store_subtitle}</p>
        <div className="store-header-actions">
          <a href="/home" className="btn btn-glass" onClick={(e) => { e.preventDefault(); onGoHome(); }}>
            Home
          </a>
          <a href="/order" className="btn btn-glass" onClick={(e) => { e.preventDefault(); onCustomOrder(); }}>
            Upload Custom Model
          </a>
        </div>
        {totalVisibleCount > 4 && (
          <div className="store-search-wrap">
            <input
              type="search"
              className="store-search-input"
              placeholder="Search items..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search store items"
            />
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <div className="card" style={{ maxWidth: 460, margin: '24px auto', textAlign: 'center', padding: 32 }}>
          <p style={{ margin: '0 0 14px' }}>No matching store items found.</p>
          {searchQuery && (
            <button type="button" className="btn btn-glass" onClick={() => setSearchQuery('')}>
              Show All Items
            </button>
          )}
        </div>
      ) : (
        <div className="store-grid">
          {items.map((p) => {
            const parts = productParts(p, palette);
            const colors = parts ? parts[0].colors : productColors(p, palette);
            const firstPicks = parts
              ? Object.fromEntries(parts.map((pt) => [pt.key, pt.colors[0]]))
              : { body: colors[0] };
            const cardColor = parts ? previewColor(parts, firstPicks) : colors[0];
            const first = buildSlides(p, cardColor, resolveAsset, firstPicks)[0];
            const prices = allPrices(p, parts ? [cardColor] : colors);
            const minPrice = Math.min(...prices);
            const maxPrice = Math.max(...prices);
            const priceLabel = maxPrice > minPrice
              ? `${formatNumber(minPrice)} - ${formatPrice(maxPrice)}`
              : formatPrice(minPrice);
            const isSoldOut = p.in_stock === false;

            return (
              <button
                key={p.id}
                type="button"
                className={`store-card${isSoldOut ? ' is-sold-out' : ''}`}
                onClick={() => setActive(p)}
                aria-label={`${p.name}, ${priceLabel}`}
              >
                <div className="store-card-media">
                  <Slide
                    key={first?.kind === 'layers' ? first.srcs.join('|') : (first?.src || p.id)}
                    slide={first}
                    product={p}
                    color={cardColor}
                  />
                  {isSoldOut ? (
                    <span className="store-badge store-badge-soldout">Sold Out</span>
                  ) : (
                    p.badge && <span className="store-badge">{p.badge}</span>
                  )}
                </div>
                <div className="store-card-body">
                  <h4>{p.name}</h4>
                  <div className="store-card-dots" aria-hidden="true">
                    {colors.slice(0, 6).map((c) => (
                      <span
                        key={c.name}
                        style={{
                          background: c.hex2
                            ? `linear-gradient(180deg, ${c.hex} 0 50%, ${c.hex2} 50% 100%)`
                            : c.hex,
                        }}
                      />
                    ))}
                    {colors.length > 6 && <em>+{colors.length - 6}</em>}
                  </div>
                  <span className="store-price">{priceLabel}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {active && (
        <ProductModal
          key={active.id}
          product={active}
          palette={palette}
          onClose={close}
          whatsappNumber={whatsappNumber}
          resolveAsset={resolveAsset}
          onSubmitStoreOrder={onSubmitStoreOrder}
          onTrackOrder={onTrackOrder}
          copyToClipboard={copyToClipboard}
        />
      )}
    </section>
  );
}
