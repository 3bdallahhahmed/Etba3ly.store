// src/components/DeliveryFields.jsx
// Shared fulfillment selector: Campus Pickup (free) vs Governorate Delivery with required address.
// Strictly zero emojis.
import { normalizeShippingZones, resolveShippingZone } from '../utils/pricingEngine.js';
import { createInitialDeliveryState } from '../utils/deliveryUtils.js';

export default function DeliveryFields({
  value,
  onChange,
  shippingZones = null,
  errors = {},
  idPrefix = 'delivery',
}) {
  const state = value || createInitialDeliveryState(shippingZones);
  const zones = normalizeShippingZones(shippingZones);
  const enabledZones = Object.values(zones).filter((z) => z.enabled !== false);
  const activeZone = resolveShippingZone(zones, state.zoneKey);

  const patch = (next) => {
    if (typeof onChange === 'function') {
      onChange({ ...state, ...next });
    }
  };

  return (
    <div className="delivery-fields">
      <div className="delivery-toggle" role="radiogroup" aria-label="Fulfillment method">
        <button
          type="button"
          role="radio"
          aria-checked={state.mode !== 'shipping'}
          className={state.mode !== 'shipping' ? 'selected' : ''}
          onClick={() => patch({ mode: 'pickup' })}
        >
          <span>Campus Pickup</span>
          <small>Free</small>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={state.mode === 'shipping'}
          className={state.mode === 'shipping' ? 'selected' : ''}
          onClick={() => patch({ mode: 'shipping', zoneKey: activeZone?.key || 'alexandria' })}
        >
          <span>Delivery</span>
          <small>{enabledZones.length > 0 ? `From ${Math.min(...enabledZones.map((z) => Number(z.cost) || 0))} EGP` : 'Courier'}</small>
        </button>
      </div>

      {state.mode === 'shipping' && (
        <div className="delivery-address-box">
          <div className="delivery-field">
            <label htmlFor={`${idPrefix}-zone`}>
              Delivery Zone <span className="delivery-req">*</span>
            </label>
            <select
              id={`${idPrefix}-zone`}
              value={activeZone?.key || ''}
              onChange={(e) => patch({ zoneKey: e.target.value })}
            >
              {enabledZones.map((z) => (
                <option key={z.key} value={z.key}>
                  {z.name} (+{Number(z.cost || 0).toFixed(0)} EGP)
                </option>
              ))}
            </select>
          </div>

          <div className="delivery-field">
            <label htmlFor={`${idPrefix}-area`}>
              City / District <span className="delivery-req">*</span>
            </label>
            <input
              id={`${idPrefix}-area`}
              type="text"
              value={state.area || ''}
              onChange={(e) => patch({ area: e.target.value })}
              placeholder="e.g., Smouha, Maadi, Mansoura"
              aria-invalid={Boolean(errors.area)}
            />
            {errors.area && <span className="delivery-err">{errors.area}</span>}
          </div>

          <div className="delivery-field">
            <label htmlFor={`${idPrefix}-street`}>
              Street, Building &amp; Apartment <span className="delivery-req">*</span>
            </label>
            <input
              id={`${idPrefix}-street`}
              type="text"
              value={state.street || ''}
              onChange={(e) => patch({ street: e.target.value })}
              placeholder="e.g., 14 El-Horreya St, Bldg 5, Apt 12"
              aria-invalid={Boolean(errors.street)}
            />
            {errors.street && <span className="delivery-err">{errors.street}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
