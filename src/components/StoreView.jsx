import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import STORE_PRODUCTS from "../data/storeProducts";
import ProductArt from "./ProductArt";
import { buildWhatsAppUrl } from "../utils/whatsapp";
import "./store.css";

const formatPrice = (value) => `${Number(value || 0).toLocaleString("en-US")} EGP`;

function ProductMedia({ product, resolveAsset, large = false }) {
  const [broken, setBroken] = useState(false);
  if (product.image && !broken) {
    const src = /^https?:\/\//.test(product.image) ? product.image : resolveAsset(product.image);
    return <img src={src} alt={product.name} loading="lazy" onError={() => setBroken(true)} />;
  }
  return <ProductArt art={product.art} size={large ? 150 : 110} />;
}

function ProductModal({ product, onClose, whatsappNumber, resolveAsset }) {
  const [qty, setQty] = useState(1);
  const [values, setValues] = useState({});
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const options = product.options || [];
  const missing = options.filter((o) => o.required && !String(values[o.key] || "").trim());
  const total = product.price * qty;

  const message = [
    "Hello Etba3ly! I'd like to order from the store:",
    `${product.name} x${qty} (${formatPrice(product.price)} each)`,
    ...options
      .filter((o) => String(values[o.key] || "").trim())
      .map((o) => `${o.label}: ${String(values[o.key]).trim()}`),
    `Total: ${formatPrice(total)}`,
  ].join("\n");

  const handleOrder = (e) => {
    if (missing.length > 0) {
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
        <div className="store-modal-media"><ProductMedia product={product} resolveAsset={resolveAsset} large /></div>
        <h2 id="store-modal-title">{product.name}</h2>
        <p>{product.description}</p>

        {options.map((o) => {
          const invalid = touched && o.required && !String(values[o.key] || "").trim();
          return (
            <label key={o.key} className="store-field">
              <span>{o.label}{o.required ? "" : " (optional)"}</span>
              <input
                value={values[o.key] || ""}
                maxLength={o.maxLength}
                placeholder={o.placeholder}
                aria-invalid={invalid}
                className={invalid ? "store-input-error" : ""}
                onChange={(e) => setValues((v) => ({ ...v, [o.key]: e.target.value }))}
              />
              {invalid && <small className="store-error">This field is required.</small>}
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

  return (
    <section className="store-section animate-in">
      <div className="store-header">
        <div className="eyebrow-tag">READY-MADE STORE</div>
        <h1>Shop Ready Designs</h1>
        <p>Tested prints at fixed prices. Pick one, add your details, and order in a tap.</p>
        <div className="store-header-actions">
          <a href="/home" className="btn btn-glass" onClick={(e) => { e.preventDefault(); onGoHome(); }}>Back to Home</a>
          <a href="/order" className="btn btn-glass" onClick={(e) => { e.preventDefault(); onCustomOrder(); }}>Need something custom?</a>
        </div>
      </div>

      <div className="store-grid">
        {items.map((p) => (
          <button key={p.id} type="button" className="store-card" onClick={() => setActive(p)} aria-label={`${p.name}, ${formatPrice(p.price)}`}>
            <div className="store-card-media">
              <ProductMedia product={p} resolveAsset={resolveAsset} />
              {p.badge && <span className="store-badge">{p.badge}</span>}
            </div>
            <div className="store-card-body">
              <h4>{p.name}</h4>
              <span className="store-price">{formatPrice(p.price)}</span>
            </div>
          </button>
        ))}
      </div>

      {active && (
        <ProductModal
          key={active.id}
          product={active}
          onClose={() => setActive(null)}
          whatsappNumber={whatsappNumber}
          resolveAsset={resolveAsset}
        />
      )}
    </section>
  );
}
