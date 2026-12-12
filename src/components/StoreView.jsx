import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import STORE_PRODUCTS, { STORE_COLORS } from "../data/storeProducts";
import ProductArt from "./ProductArt";
import { buildWhatsAppUrl } from "../utils/whatsapp";
import "./store.css";

const formatPrice = (value) => `${Number(value || 0).toLocaleString("en-US")} EGP`;

/** Colors (or styles) a product offers, as {name, hex, hex2?, price?}. The first is the default. */
function productColors(product) {
  if (!Array.isArray(product.colors) || product.colors.length === 0) return STORE_COLORS;
  const list = product.colors.map(resolveColor).filter(Boolean);
  return list.length ? list : STORE_COLORS;
}

const resolveColor = (n) => (n && typeof n === "object" && n.name)
  ? n
  : STORE_COLORS.find((c) => c.name.toLowerCase() === String(n).toLowerCase());

/** Part pickers for multi-color prints, as [{key, label, colors:[{name,hex}]}]. */
function productParts(product) {
  if (!Array.isArray(product.parts) || product.parts.length === 0) return null;
  return product.parts.map((p) => {
    const colors = (p.colors || []).map(resolveColor).filter(Boolean);
    return { ...p, colors: colors.length ? colors : STORE_COLORS };
  });
}

const choiceLabel = (ch) => (typeof ch === "object" ? ch.label : ch);
const defaultChoice = (o) => (o.choices || [])[Number.isInteger(o.default) ? o.default : 0];

/** Combined color used by previews: first part is the main color, second part is hex2. */
function previewColor(parts, picked) {
  const a = picked[parts[0].key];
  const b = parts[1] ? picked[parts[1].key] : null;
  return { name: parts.map((p) => picked[p.key].name).join(" / "), hex: a.hex, hex2: b ? b.hex : undefined };
}

/** Price: a picked choice with a price wins, then a color/style price, then the product price. */
function priceFor(product, color, values = {}) {
  for (const o of product.options || []) {
    if (o.type !== "choice") continue;
    const label = values[o.key] || choiceLabel(defaultChoice(o));
    const ch = (o.choices || []).find((c) => choiceLabel(c) === label);
    if (ch && typeof ch === "object" && Number.isFinite(ch.price)) return ch.price;
  }
  return color && Number.isFinite(color.price) ? color.price : product.price;
}

/** Every possible price, for the "From" label on cards. */
function allPrices(product, colors) {
  const list = colors.map((c) => priceFor(product, c));
  for (const o of product.options || []) {
    if (o.type !== "choice") continue;
    for (const ch of o.choices || []) if (typeof ch === "object" && Number.isFinite(ch.price)) list.push(ch.price);
  }
  return list;
}

const SPOTIFY_RE = /^(https?:\/\/)?(open\.spotify\.com\/(intl-[a-z]+\/)?track\/[A-Za-z0-9]+|spotify\.link\/[A-Za-z0-9]+)/i;

/** Returns an error message for an option value, or "" when it is fine. */
function optionError(o, value) {
  const v = String(value || "").trim();
  if (o.required && !v) return "This field is required.";
  if (o.type === "spotify" && v && !SPOTIFY_RE.test(v)) return "Paste a Spotify song link.";
  return "";
}

/** Placeholder views used when a product has no photos yet. */
const ART_VIEWS = [
  { label: "Front", transform: "none" },
  { label: "Angle", transform: "rotate(-16deg) scale(0.92)" },
  { label: "Detail", transform: "scale(1.7) translateY(8%)" },
];

const colorSlug = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Slides for a product in a given color. Each slide is {kind, src?, srcs?, tint, label}.
 * layerColors maps a render layer (a part key, or "body") to its chosen color.
 */
function buildSlides(product, color, resolveAsset, layerColors = {}) {
  const resolve = (p) => (/^https?:\/\//.test(p) ? p : resolveAsset(p));
  const ph = product.photos;
  const photoSlides = ph && Array.isArray(ph.files)
    ? ph.files.map((f, i) => ({ kind: "img", src: resolve(f), tint: false, photo: true, credit: ph.credit, label: `Photo ${i + 1}` }))
    : [];
  return [...photoSlides, ...buildColorSlides(product, color, resolve, layerColors)];
}

/** Slides that follow the chosen color: renders, tinted images, or placeholder art. */
function buildColorSlides(product, color, resolve, layerColors) {
  const r = product.renders;
  if (r && Array.isArray(r.views) && r.views.length) {
    return r.views.map((view) => ({
      kind: "layers",
      label: view.label || view.id,
      srcs: [
        resolve(`${r.dir}/${view.id}-shadow.webp`),
        ...(r.fixed || []).map((f) => resolve(`${r.dir}/${view.id}-${f}.webp`)),
        ...(r.layers || ["body"]).map((layer) => {
          const c = layerColors[layer] || color;
          return resolve(`${r.dir}/${view.id}-${layer}-${colorSlug(c.name)}.webp`);
        }),
      ],
    }));
  }
  const byColor = product.imagesByColor && product.imagesByColor[color.name];
  // (resolve is passed in from buildSlides)
  if (Array.isArray(byColor) && byColor.length) {
    return byColor.map((p, i) => ({ kind: "img", src: resolve(p), tint: false, label: `Photo ${i + 1}` }));
  }
  if (Array.isArray(product.images) && product.images.length) {
    return product.images.map((p, i) => ({ kind: "img", src: resolve(p), tint: true, label: `Photo ${i + 1}` }));
  }
  return ART_VIEWS.map((v) => ({ kind: "art", transform: v.transform, label: v.label }));
}

/** One slide, recolored to the chosen color. */
function Slide({ slide, product, color, large }) {
  const [broken, setBroken] = useState(false);
  if (slide.kind === "layers") {
    return (
      <div className="store-render" role="img" aria-label={`${product.name} in ${color.name}, ${slide.label}`}>
        {slide.srcs.map((src, i) => (
          <img key={i} src={src} alt="" aria-hidden="true" draggable="false" loading={large ? "eager" : "lazy"} />
        ))}
      </div>
    );
  }
  if (slide.kind === "img" && slide.photo && !broken) {
    return (
      <div className="store-photo">
        <img src={slide.src} alt={`${product.name}, ${slide.label}`} loading={large ? "eager" : "lazy"} draggable="false" onError={() => setBroken(true)} />
        {large && slide.credit && <span className="store-photo-credit">Photo: {slide.credit}</span>}
      </div>
    );
  }
  if (slide.kind === "img" && !broken) {
    const mask = `url("${slide.src}")`;
    return (
      <div className="store-tint">
        <img src={slide.src} alt={`${product.name} in ${color.name}, ${slide.label}`} loading="lazy" draggable="false" onError={() => setBroken(true)} />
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
    <div className="store-art-view" style={{ transform: slide.transform || "none" }} role="img" aria-label={`${product.name} in ${color.name}, ${slide.label}`}>
      <ProductArt art={product.art} size={large ? 170 : 110} color={color.hex} color2={color.hex2} />
    </div>
  );
}

const Chevron = ({ dir }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {dir === "left" ? <path d="M15 6l-6 6 6 6" /> : <path d="M9 6l6 6-6 6" />}
  </svg>
);

/** Swipeable gallery: native scroll-snap for touch, arrows and dots for mouse. */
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
    // Picking a color while looking at a designer photo shows the first view in that color.
    if (el && firstColorSlide > 0 && slides[index] && slides[index].photo) {
      el.scrollTo({ left: firstColorSlide * el.clientWidth, behavior: "smooth" });
    }
  }, [colorKey, firstColorSlide, index, slides]);

  const goTo = useCallback((i) => {
    const el = trackRef.current;
    if (!el) return;
    const next = Math.max(0, Math.min(slides.length - 1, i));
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
  }, [slides.length]);

  const onScroll = () => {
    const el = trackRef.current;
    if (!el || !el.clientWidth) return;
    setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowLeft") { e.preventDefault(); goTo(index - 1); }
    if (e.key === "ArrowRight") { e.preventDefault(); goTo(index + 1); }
  };

  return (
    <div className="store-carousel" aria-roledescription="carousel" aria-label={`${product.name} photos`}>
      <div className="store-carousel-track" ref={trackRef} onScroll={onScroll} tabIndex={0} onKeyDown={onKeyDown}>
        {slides.map((s, i) => (
          <div className="store-carousel-slide" key={i} aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`}>
            <Slide slide={s} product={product} color={color} large />
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <>
          <button type="button" className="store-carousel-arrow left" onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Previous photo"><Chevron dir="left" /></button>
          <button type="button" className="store-carousel-arrow right" onClick={() => goTo(index + 1)} disabled={index === slides.length - 1} aria-label="Next photo"><Chevron dir="right" /></button>
          <div className="store-carousel-dots">
            {slides.map((s, i) => (
              <button type="button" key={i} className={i === index ? "active" : ""} onClick={() => goTo(i)} aria-label={`Show ${s.label}`} aria-current={i === index} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ColorPicker({ colors, value, onChange, label = "Color" }) {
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
            className={`store-swatch ${c.name === value.name ? "selected" : ""}`}
            onClick={() => onChange(c)}
          >
            <span style={{ background: c.hex2 ? `linear-gradient(180deg, ${c.hex} 0 50%, ${c.hex2} 50% 100%)` : c.hex }} />
          </button>
        ))}
      </div>
    </div>
  );
}

function ProductModal({ product, onClose, whatsappNumber, resolveAsset }) {
  const colors = useMemo(() => productColors(product), [product]);
  const parts = useMemo(() => productParts(product), [product]);
  const [singleColor, setColor] = useState(colors[0]);
  const [partColors, setPartColors] = useState(() => (parts ? Object.fromEntries(parts.map((p) => [p.key, p.colors[0]])) : {}));
  const color = parts ? previewColor(parts, partColors) : singleColor;
  const [qty, setQty] = useState(1);
  const [values, setValues] = useState({});
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const layerColors = parts ? partColors : { body: singleColor };
  const slides = useMemo(() => buildSlides(product, color, resolveAsset, layerColors), [product, color, resolveAsset, layerColors]);
  const options = product.options || [];
  const invalidOptions = options.filter((o) => optionError(o, values[o.key]));
  const unitPrice = priceFor(product, color, values);
  const total = unitPrice * qty;

  const message = [
    "Hello Etba3ly! I'd like to order from the store:",
    `${product.name} x${qty} (${formatPrice(unitPrice)} each)`,
    ...(parts
      ? parts.map((p) => `${p.label}: ${partColors[p.key].name}`)
      : [`${product.colorLabel || "Color"}: ${color.name}`]),
    ...options
      .map((o) => [o, o.type === "choice" ? (values[o.key] || choiceLabel(defaultChoice(o))) : values[o.key]])
      .filter(([, v]) => String(v || "").trim())
      .map(([o, v]) => `${o.label}: ${String(v).trim()}`),
    `Total: ${formatPrice(total)}`,
  ].join("\n");

  const handleOrder = (e) => {
    if (invalidOptions.length > 0) {
      e.preventDefault();
      setTouched(true);
    }
  };

  return createPortal(
    <div className="modal-overlay store-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="store-modal-title">
      <div className="modal-content store-modal" onClick={(e) => e.stopPropagation()}>
        <button className="store-modal-close" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>

        <Carousel key={product.id} slides={slides} product={product} color={color} />

        <h2 id="store-modal-title">{product.name}</h2>
        <div className="store-modal-price">{formatPrice(unitPrice)}</div>
        <p>{product.description}</p>

        {parts
          ? parts.map((p) => (
            <ColorPicker
              key={p.key}
              colors={p.colors}
              value={partColors[p.key]}
              label={p.label}
              onChange={(c) => setPartColors((prev) => ({ ...prev, [p.key]: c }))}
            />
          ))
          : <ColorPicker colors={colors} value={color} onChange={setColor} label={product.colorLabel || "Color"} />}

        {options.map((o) => {
          if (o.type === "choice" && Array.isArray(o.choices)) {
            const current = values[o.key] || choiceLabel(defaultChoice(o));
            return (
              <div key={o.key} className="store-field">
                <span>{o.label}</span>
                <div className="store-choices" role="radiogroup" aria-label={o.label}>
                  {o.choices.map((ch) => {
                    const lbl = choiceLabel(ch);
                    const price = typeof ch === "object" && Number.isFinite(ch.price) ? ch.price : null;
                    return (
                      <button
                        key={lbl}
                        type="button"
                        role="radio"
                        aria-checked={lbl === current}
                        className={lbl === current ? "selected" : ""}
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
          const error = touched ? optionError(o, values[o.key]) : "";
          return (
            <label key={o.key} className="store-field">
              <span>{o.label}{o.required ? "" : " (optional)"}</span>
              <input
                type={o.type === "spotify" ? "url" : "text"}
                inputMode={o.type === "spotify" ? "url" : undefined}
                value={values[o.key] || ""}
                maxLength={o.maxLength}
                placeholder={o.placeholder}
                aria-invalid={Boolean(error)}
                className={error ? "store-input-error" : ""}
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

        <div className="store-total-row">
          <span>Total</span>
          <strong>{formatPrice(total)}</strong>
        </div>

        <a
          className="btn btn-accent store-order-btn"
          href={buildWhatsAppUrl(whatsappNumber, message)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleOrder}
        >
          Order on WhatsApp
        </a>
      </div>
    </div>,
    document.body
  );
}

/**
 * Ready-made products grid. Products live in src/data/storeProducts.js.
 */
export default function StoreView({ onGoHome, onCustomOrder, whatsappNumber, resolveAsset = (p) => p, products = STORE_PRODUCTS }) {
  const [active, setActive] = useState(null);
  const items = useMemo(() => products.filter((p) => p && p.id && p.name), [products]);
  const close = useCallback(() => setActive(null), []);

  return (
    <section className="store-section animate-in">
      <div className="store-header">
        <div className="eyebrow-tag">READY-MADE STORE</div>
        <h1>Shop Ready Designs</h1>
        <p>Tested prints at fixed prices. Pick one, choose a color, and order in a tap.</p>
        <div className="store-header-actions">
          <a href="/home" className="btn btn-glass" onClick={(e) => { e.preventDefault(); onGoHome(); }}>Back to Home</a>
          <a href="/order" className="btn btn-glass" onClick={(e) => { e.preventDefault(); onCustomOrder(); }}>Need something custom?</a>
        </div>
      </div>

      <div className="store-grid">
        {items.map((p) => {
          const parts = productParts(p);
          const colors = parts ? parts[0].colors : productColors(p);
          const firstPicks = parts ? Object.fromEntries(parts.map((pt) => [pt.key, pt.colors[0]])) : { body: colors[0] };
          const cardColor = parts ? previewColor(parts, firstPicks) : colors[0];
          const first = buildSlides(p, cardColor, resolveAsset, firstPicks)[0];
          const prices = allPrices(p, parts ? [cardColor] : colors);
          const minPrice = Math.min(...prices);
          const priceLabel = (Math.max(...prices) > minPrice ? "From " : "") + formatPrice(minPrice);
          return (
            <button key={p.id} type="button" className="store-card" onClick={() => setActive(p)} aria-label={`${p.name}, ${priceLabel}`}>
              <div className="store-card-media">
                <Slide slide={first} product={p} color={cardColor} />
                {p.badge && <span className="store-badge">{p.badge}</span>}
              </div>
              <div className="store-card-body">
                <h4>{p.name}</h4>
                <div className="store-card-dots" aria-hidden="true">
                  {colors.slice(0, 6).map((c) => <span key={c.name} style={{ background: c.hex2 ? `linear-gradient(180deg, ${c.hex} 0 50%, ${c.hex2} 50% 100%)` : c.hex }} />)}
                  {colors.length > 6 && <em>+{colors.length - 6}</em>}
                </div>
                <span className="store-price">{priceLabel}</span>
              </div>
            </button>
          );
        })}
      </div>

      {active && (
        <ProductModal
          key={active.id}
          product={active}
          onClose={close}
          whatsappNumber={whatsappNumber}
          resolveAsset={resolveAsset}
        />
      )}
    </section>
  );
}
