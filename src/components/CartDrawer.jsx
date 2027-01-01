// src/components/CartDrawer.jsx
// Slide-out unified shopping cart drawer supporting Ready-Made Store items + Custom 3D Prints.
// Strictly zero emojis.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ProductArt from './ProductArt';
import DeliveryFields from './DeliveryFields';
import {
  createInitialDeliveryState,
  validateDeliveryState,
} from '../utils/deliveryUtils';
import { calculateCartTotals } from '../utils/cartUtils';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import './store.css';

const formatEgp = (value) => `${Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} EGP`;
const isValidPhone = (raw) => /^01[0125]\d{8}$/.test(String(raw || '').replace(/[\s\-()]/g, ''));

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

export default function CartDrawer({
  isOpen,
  onClose,
  cartItems = [],
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onSubmitCartOrder,
  onBrowseStore,
  onCustomOrder,
  onTrackOrder,
  copyToClipboard,
  shippingZones = null,
  pricingSettings = {},
  whatsappNumber = '',
}) {
  const readSavedUser = () => {
    try {
      return JSON.parse(localStorage.getItem('jp_user_info') || '{}');
    } catch {
      return {};
    }
  };

  const [customerName, setCustomerName] = useState(() => readSavedUser().name || '');
  const [customerPhone, setCustomerPhone] = useState(() => readSavedUser().phone || '');
  const [customerEmail, setCustomerEmail] = useState(() => readSavedUser().email || '');
  const [customerNote, setCustomerNote] = useState('');
  const [deliveryState, setDeliveryState] = useState(() => createInitialDeliveryState(shippingZones));
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  const totals = useMemo(
    () => calculateCartTotals(cartItems, deliveryState, shippingZones, pricingSettings),
    [cartItems, deliveryState, shippingZones, pricingSettings]
  );

  if (!isOpen) return null;

  const handleClose = () => {
    setConfirmed(null);
    setSubmitError('');
    setErrors({});
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    const nextErrs = {};

    if (!customerName.trim()) {
      nextErrs.name = 'Please enter your name.';
    }
    if (!isValidPhone(customerPhone)) {
      nextErrs.phone = 'Enter a valid Egyptian mobile number (01...).';
    }
    const deliv = validateDeliveryState(deliveryState, shippingZones);
    if (!deliv.ok) {
      Object.assign(nextErrs, deliv.errors);
    }

    setErrors(nextErrs);
    if (Object.keys(nextErrs).length > 0) return;

    if (cartItems.length === 0) {
      setSubmitError('Your cart is empty.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onSubmitCartOrder({
        items: cartItems,
        totals,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || null,
        customerNote: customerNote.trim(),
        delivery: deliv,
      });

      if (result?.ok) {
        setConfirmed({
          trackingCode: result.trackingCode,
          total: totals.grandTotal,
          deposit: totals.depositRequired,
          balance: totals.remainingBalance,
          pieces: totals.totalPieces,
          deliveryLabel: deliv.mode === 'shipping' ? `${deliv.zoneName} (+${formatEgp(deliv.shippingFee)})` : 'Campus Pickup (Free)',
          address: deliv.address,
        });
        setCustomerNote('');
        if (typeof onClearCart === 'function') onClearCart();
      } else {
        setSubmitError(result?.error || 'Could not place your order. Please try again.');
      }
    } catch (err) {
      setSubmitError(err?.message || 'Could not place your order.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="cart-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping cart"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <aside className="cart-drawer">
        <div className="cart-drawer-head">
          <div>
            <h2>{confirmed ? 'Order Placed' : `Your Cart (${totals.totalPieces})`}</h2>
            {!confirmed && cartItems.length > 0 && (
              <p>Combine store items and custom prints into one order.</p>
            )}
          </div>
          <button type="button" className="cart-close-btn" onClick={handleClose} aria-label="Close cart">
            <CloseIcon />
          </button>
        </div>

        {confirmed ? (
          <div className="cart-confirmed">
            <div className="store-confirmed-icon" aria-hidden="true">
              <CheckIcon />
            </div>
            <h3>Order confirmed</h3>
            <p className="cart-confirmed-sub">
              {confirmed.pieces} piece{confirmed.pieces === 1 ? '' : 's'} queued · {confirmed.deliveryLabel}
            </p>
            <div className="store-tracking-box">
              <span>Tracking Code</span>
              <button
                type="button"
                onClick={() => copyToClipboard && copyToClipboard(confirmed.trackingCode)}
              >
                <strong>{confirmed.trackingCode}</strong>
                <small>Copy</small>
              </button>
            </div>
            <div className="cart-summary-card">
              <div><span>Total</span><strong>{formatEgp(confirmed.total)}</strong></div>
              <div><span>50% Deposit (items)</span><strong>{formatEgp(confirmed.deposit)}</strong></div>
              <div><span>Due on Receipt</span><strong>{formatEgp(confirmed.balance)}</strong></div>
            </div>
            {confirmed.address && (
              <p className="cart-address-note">Delivering to: {confirmed.address}</p>
            )}
            <div className="store-confirmed-actions" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn btn-accent"
                style={{ width: '100%' }}
                onClick={() => {
                  const code = confirmed.trackingCode;
                  handleClose();
                  if (onTrackOrder) onTrackOrder(code);
                }}
              >
                Track Order
              </button>
              {whatsappNumber && (
                <a
                  href={buildWhatsAppUrl(
                    whatsappNumber,
                    `Hello Etba3ly! I just placed order ${confirmed.trackingCode} (${confirmed.pieces} pcs, total ${formatEgp(confirmed.total)}, ${confirmed.deliveryLabel}).`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-glass"
                  style={{ width: '100%' }}
                >
                  Confirm on WhatsApp
                </a>
              )}
              <button type="button" className="store-text-btn" onClick={handleClose}>
                Continue Shopping
              </button>
            </div>
          </div>
        ) : cartItems.length === 0 ? (
          <div className="cart-empty">
            <p>Your cart is empty.</p>
            <div className="cart-empty-actions">
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => {
                  handleClose();
                  if (onBrowseStore) onBrowseStore();
                }}
              >
                Browse Ready-Made Shop
              </button>
              <button
                type="button"
                className="btn btn-glass"
                onClick={() => {
                  handleClose();
                  if (onCustomOrder) onCustomOrder();
                }}
              >
                Upload Custom 3D Print
              </button>
            </div>
          </div>
        ) : (
          <form className="cart-form" onSubmit={handleSubmit} noValidate>
            <div className="cart-scroll-body">
              {/* Items */}
              <ul className="cart-items-list">
                {cartItems.map((item) => {
                  const lineTotal = (Number(item.unitPrice) || 0) * (Number(item.qty) || 1);
                  return (
                    <li key={item.id} className="cart-item">
                      <div className="cart-item-thumb">
                        {item.thumbnail ? (
                          <img src={item.thumbnail} alt={item.name} />
                        ) : (
                          <ProductArt art={item.art || 'cube'} size={36} />
                        )}
                      </div>
                      <div className="cart-item-info">
                        <div className="cart-item-top">
                          <strong>{item.name}</strong>
                          <span className="cart-item-kind">
                            {item.kind === 'custom' ? 'Custom' : 'Store'}
                          </span>
                        </div>
                        {item.summary && <div className="cart-item-sub">{item.summary}</div>}
                        {item.oversize && (
                          <div className="cart-item-warn">Exceeds 256mm bed — workshop will review splitting</div>
                        )}
                        {item.meshWarn && (
                          <div className="cart-item-warn">Mesh check flagged — workshop will verify</div>
                        )}
                        <div className="cart-item-bottom">
                          {item.kind === 'store' ? (
                            <div className="store-qty cart-mini-qty">
                              <button
                                type="button"
                                onClick={() => onUpdateQty(item.id, item.qty - 1)}
                                disabled={item.qty <= 1}
                                aria-label="Decrease quantity"
                              >
                                &minus;
                              </button>
                              <span>{item.qty}</span>
                              <button
                                type="button"
                                onClick={() => onUpdateQty(item.id, item.qty + 1)}
                                aria-label="Increase quantity"
                              >
                                +
                              </button>
                            </div>
                          ) : (
                            <span className="cart-item-qty-label">
                              {item.weightGrams > 0 ? `${item.weightGrams.toFixed(1)} g` : 'Pending quote'}
                            </span>
                          )}
                          <div className="cart-item-right">
                            <span className="cart-item-price">
                              {item.hasPendingQuote && item.unitPrice === 0 ? 'Quote' : formatEgp(lineTotal)}
                            </span>
                            <button
                              type="button"
                              className="cart-remove-btn"
                              onClick={() => onRemoveItem(item.id)}
                              aria-label={`Remove ${item.name}`}
                              title="Remove"
                            >
                              <TrashIcon />
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Customer Details */}
              <div className="cart-section">
                <div className="cart-section-title">Contact &amp; Delivery</div>
                <div className="store-field-row">
                  <div className="store-field">
                    <label htmlFor="cart-name">Your name *</label>
                    <input
                      id="cart-name"
                      type="text"
                      value={customerName}
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        if (errors.name) setErrors((p) => ({ ...p, name: '' }));
                      }}
                      placeholder="Full name"
                      aria-invalid={Boolean(errors.name)}
                    />
                    {errors.name && <span className="delivery-err">{errors.name}</span>}
                  </div>
                  <div className="store-field">
                    <label htmlFor="cart-phone">Phone (01...) *</label>
                    <input
                      id="cart-phone"
                      type="tel"
                      inputMode="tel"
                      value={customerPhone}
                      onChange={(e) => {
                        setCustomerPhone(e.target.value);
                        if (errors.phone) setErrors((p) => ({ ...p, phone: '' }));
                      }}
                      placeholder="01XXXXXXXXX"
                      aria-invalid={Boolean(errors.phone)}
                    />
                    {errors.phone && <span className="delivery-err">{errors.phone}</span>}
                  </div>
                </div>

                <div className="store-field">
                  <label htmlFor="cart-email">Email (optional)</label>
                  <input
                    id="cart-email"
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>

                <DeliveryFields
                  value={deliveryState}
                  onChange={(next) => {
                    setDeliveryState(next);
                    if (errors.area || errors.street) {
                      setErrors((p) => ({ ...p, area: '', street: '' }));
                    }
                  }}
                  shippingZones={shippingZones}
                  errors={errors}
                  idPrefix="cart-delivery"
                />

                <div className="store-field" style={{ marginTop: 10 }}>
                  <label htmlFor="cart-note">Notes (optional)</label>
                  <input
                    id="cart-note"
                    type="text"
                    maxLength={240}
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    placeholder="Pickup time, gift note, or special request"
                  />
                </div>
              </div>
            </div>

            {/* Footer Totals & Submit */}
            <div className="cart-drawer-foot">
              <div className="cart-summary-card">
                <div>
                  <span>Items Subtotal</span>
                  <strong>{formatEgp(totals.itemsSubtotal)}</strong>
                </div>
                {totals.deliveryMode === 'shipping' && totals.shippingZone && (
                  <div>
                    <span>Delivery ({totals.shippingZone.name})</span>
                    <strong>{formatEgp(totals.shippingFee)}</strong>
                  </div>
                )}
                <div className="cart-total-row">
                  <span>Total</span>
                  <strong>{formatEgp(totals.grandTotal)}</strong>
                </div>
                <div className="cart-deposit-row">
                  <span>50% Deposit (items): <strong>{formatEgp(totals.depositRequired)}</strong></span>
                  <span>On {totals.deliveryMode === 'shipping' ? 'delivery' : 'pickup'}: <strong>{formatEgp(totals.remainingBalance)}</strong></span>
                </div>
              </div>

              {submitError && <div className="store-field-error" style={{ marginBottom: 8 }}>{submitError}</div>}

              <button type="submit" className="btn btn-accent" style={{ width: '100%' }} disabled={submitting}>
                {submitting ? 'Placing order...' : `Place Combined Order · ${formatEgp(totals.grandTotal)}`}
              </button>
              <button type="button" className="store-text-btn" onClick={handleClose} style={{ width: '100%', marginTop: 6 }}>
                Continue Shopping
              </button>
            </div>
          </form>
        )}
      </aside>
    </div>,
    document.body
  );
}
