// src/utils/siteConfigPersistence.js
// Unified persistence helper for site_config so why_text, pricing_config,
// and store_config never clobber one another, with automatic fallback when
// optional columns are absent in an unmigrated database.

export const META_TAG_REGEX = /\s*<!--ETBA3LY_META:(.*?)-->/s;
export const LEGACY_RATES_REGEX = /\s*<!--RATES_CATALOG:.*?-->/gs;

const OPTIONAL_SITE_CONFIG_COLUMNS = [
  'pricing_config',
  'store_config',
  'telegram_bot_token',
  'telegram_chat_id',
  'discord_webhook_url',
  'whatsapp_api_key',
  'price_review_threshold',
  'micro_order_weight_threshold',
  'micro_order_flat_price',
  'pickup_minimum',
];

/**
 * Removes internal HTML comment metadata blocks from why_text,
 * returning clean customer-facing paragraph copy.
 */
export function stripSiteConfigMeta(rawWhyText = '') {
  return String(rawWhyText || '')
    .replace(META_TAG_REGEX, '')
    .replace(LEGACY_RATES_REGEX, '')
    .trim();
}

/**
 * Extracts cleanWhyText, pricingConfig, and storeConfig from a site_config row.
 * Prefers dedicated JSONB columns when populated, falling back to embedded meta tag.
 */
export function extractSiteConfigMeta(siteConfigRow = {}) {
  const row = siteConfigRow && typeof siteConfigRow === 'object' ? siteConfigRow : {};
  const rawWhy = String(row.why_text || '');
  const cleanWhyText = stripSiteConfigMeta(rawWhy);

  let embeddedMeta = {};
  const match = rawWhy.match(META_TAG_REGEX);
  if (match && match[1]) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed && typeof parsed === 'object') {
        embeddedMeta = parsed;
      }
    } catch {
      // Ignore malformed legacy metadata comment
    }
  }

  const pricingConfig =
    row.pricing_config && typeof row.pricing_config === 'object'
      ? row.pricing_config
      : (embeddedMeta.pricing && typeof embeddedMeta.pricing === 'object' ? embeddedMeta.pricing : null);

  const storeConfig =
    row.store_config && typeof row.store_config === 'object'
      ? row.store_config
      : (embeddedMeta.store && typeof embeddedMeta.store === 'object' ? embeddedMeta.store : null);

  return { cleanWhyText, pricingConfig, storeConfig };
}

/**
 * Embeds pricingConfig / storeConfig into why_text as a hidden HTML comment
 * so unmigrated schemas preserve settings seamlessly without breaking visible copy.
 */
export function embedSiteConfigMeta(cleanWhyText = '', { pricingConfig = null, storeConfig = null } = {}) {
  const clean = stripSiteConfigMeta(cleanWhyText);
  const metaPayload = {};
  if (pricingConfig && typeof pricingConfig === 'object') {
    metaPayload.pricing = pricingConfig;
  }
  if (storeConfig && typeof storeConfig === 'object') {
    metaPayload.store = storeConfig;
  }
  if (Object.keys(metaPayload).length === 0) {
    return clean;
  }
  const tag = `<!--ETBA3LY_META:${JSON.stringify(metaPayload)}-->`;
  return clean ? `${clean}\n${tag}` : tag;
}

/**
 * Saves a partial patch to site_config (id = 1) in Supabase + localStorage cache.
 * Preserves existing pricing_config and store_config unless explicitly overridden,
 * retries without optional columns if PostgREST reports a missing column, and
 * detects RLS silent rejections (empty returned rows).
 */
export async function saveSiteConfigPatch(
  supabase,
  currentConfig = {},
  patch = {},
  { pricingConfig, storeConfig } = {}
) {
  const existingMeta = extractSiteConfigMeta(currentConfig);
  const nextPricing =
    pricingConfig !== undefined
      ? pricingConfig
      : (currentConfig?.pricing_config ?? existingMeta.pricingConfig ?? null);
  const nextStore =
    storeConfig !== undefined
      ? storeConfig
      : (currentConfig?.store_config ?? existingMeta.storeConfig ?? null);

  const baseWhy = patch.why_text !== undefined ? patch.why_text : (currentConfig?.why_text || '');
  const cleanWhy = stripSiteConfigMeta(baseWhy);
  const whyWithMeta = embedSiteConfigMeta(cleanWhy, {
    pricingConfig: nextPricing,
    storeConfig: nextStore,
  });

  const fullPayload = {
    ...patch,
    why_text: whyWithMeta,
    ...(nextPricing ? { pricing_config: nextPricing } : {}),
    ...(nextStore ? { store_config: nextStore } : {}),
  };
  delete fullPayload.id;

  const mergedLocalConfig = {
    ...currentConfig,
    ...patch,
    id: 1,
    why_text: cleanWhy,
    pricing_config: nextPricing,
    store_config: nextStore,
  };

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('etba3ly_cached_config', JSON.stringify(mergedLocalConfig));
    }
  } catch {
    // Ignore storage quota errors
  }

  if (!supabase) {
    return {
      ok: false,
      authBlocked: false,
      error: 'Database client unavailable. Changes cached locally only.',
      config: mergedLocalConfig,
    };
  }

  let { data, error } = await supabase
    .from('site_config')
    .update(fullPayload)
    .eq('id', 1)
    .select();

  if (error && error.message && /column|schema cache/i.test(error.message)) {
    const safePayload = { ...fullPayload };
    for (const col of OPTIONAL_SITE_CONFIG_COLUMNS) {
      delete safePayload[col];
    }
    const retry = await supabase
      .from('site_config')
      .update(safePayload)
      .eq('id', 1)
      .select();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    return {
      ok: false,
      authBlocked: false,
      error: error.message || 'Failed to save configuration to database.',
      config: mergedLocalConfig,
    };
  }

  if (!data || data.length === 0) {
    return {
      ok: false,
      authBlocked: true,
      error: 'Update rejected by database permissions. Please sign out and sign back into Admin.',
      config: mergedLocalConfig,
    };
  }

  return {
    ok: true,
    authBlocked: false,
    data,
    config: mergedLocalConfig,
  };
}

const unavailableOptionalTables = new Set();

export function isMissingTableError(error, status) {
  if (status === 404) return true;
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  if (code === 'PGRST205' || code === '42P01') return true;
  const msg = String(error.message || '');
  return /could not find the table|does not exist|schema cache/i.test(msg);
}

export function isOptionalTableAvailable(tableName) {
  return !unavailableOptionalTables.has(tableName);
}

export function markOptionalTableResult(tableName, { error, status } = {}) {
  if (isMissingTableError(error, status)) {
    unavailableOptionalTables.add(tableName);
    return false;
  }
  return true;
}
