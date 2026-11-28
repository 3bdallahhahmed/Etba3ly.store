// src/utils/printerCloudSync.js
// Supabase persistence and Realtime sync helpers for public.device_telemetry.

export const BRIDGE_HEARTBEAT_TTL_MS = 180 * 1000; // 3 minutes (bridge heartbeats every 60s)

export const DEVICE_TELEMETRY_SETUP_SQL = `CREATE TABLE IF NOT EXISTS public.device_telemetry (
  printer_name TEXT PRIMARY KEY,
  ip TEXT DEFAULT '',
  auto_poll BOOLEAN NOT NULL DEFAULT TRUE,
  state TEXT,
  state_label TEXT,
  percentage INTEGER,
  remaining_seconds INTEGER,
  filename TEXT DEFAULT '',
  protocol TEXT,
  last_error TEXT,
  error_code TEXT,
  checked_at TIMESTAMPTZ,
  check_requested_at TIMESTAMPTZ,
  bridge_heartbeat_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.device_telemetry ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage device telemetry" ON public.device_telemetry;
CREATE POLICY "Admins can manage device telemetry"
  ON public.device_telemetry FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'device_telemetry'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.device_telemetry;
  END IF;
END $$;`;

const STATE_LABELS = {
  idle: 'Idle',
  printing: 'Printing',
  paused: 'Paused',
  completed: 'Completed',
  error: 'Error',
  offline: 'Offline'
};

/**
 * Returns true if the PostgREST / Postgres error indicates public.device_telemetry is missing.
 */
export function isMissingTelemetryTableError(error) {
  if (!error) return false;

  if (typeof error === 'string') {
    const msg = error.toLowerCase();
    return (
      (msg.includes('device_telemetry') &&
        (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find'))) ||
      (msg.includes('relation') && msg.includes('does not exist'))
    );
  }

  const code = String(error?.code || '').toUpperCase();
  if (code === 'PGRST205' || code === '42P01') {
    return true;
  }

  const status = Number(error?.status || error?.statusCode || 0);
  const msg = String(error?.message || error?.details || error?.hint || '').toLowerCase();

  if (status === 404 && (msg.includes('device_telemetry') || msg.includes('schema cache') || msg.includes('not found'))) {
    return true;
  }

  if (
    msg.includes('device_telemetry') &&
    (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find'))
  ) {
    return true;
  }

  return msg.includes('relation') && msg.includes('device_telemetry') && msg.includes('does not exist');
}

/**
 * Checks whether a dorm bridge heartbeat timestamp is recent enough to consider the bridge online.
 */
export function isBridgeOnline(bridgeHeartbeatAt, nowMs = Date.now()) {
  if (!bridgeHeartbeatAt) return false;
  const heartbeatMs = Date.parse(bridgeHeartbeatAt);
  if (!Number.isFinite(heartbeatMs) || !Number.isFinite(nowMs)) return false;
  return nowMs - heartbeatMs <= BRIDGE_HEARTBEAT_TTL_MS;
}

/**
 * Converts a Supabase device_telemetry row into the local monitor config shape.
 */
export function rowToDeviceConfig(row) {
  if (!row || typeof row !== 'object') return null;

  const ip = typeof row.ip === 'string' ? row.ip : '';
  const autoPoll = row.auto_poll !== false;
  const hasTelemetry = Boolean(row.checked_at || row.state || row.state_label || row.last_error);

  let lastResult = null;
  if (hasTelemetry) {
    const normalizedState = row.state || (row.last_error ? 'offline' : 'idle');
    const isOk = normalizedState !== 'offline' && !row.last_error;
    const pct = typeof row.percentage === 'number' && Number.isFinite(row.percentage)
      ? row.percentage
      : null;
    const remSec = typeof row.remaining_seconds === 'number' && Number.isFinite(row.remaining_seconds)
      ? row.remaining_seconds
      : null;

    lastResult = {
      ok: isOk,
      protocol: row.protocol || null,
      state: normalizedState,
      stateLabel: row.state_label || STATE_LABELS[normalizedState] || 'Idle',
      percentage: pct,
      remainingSeconds: remSec,
      filename: typeof row.filename === 'string' ? row.filename : '',
      checkedAt: row.checked_at || null,
      error: row.last_error || null,
      code: row.error_code || null
    };
  }

  return {
    ip,
    autoPoll,
    lastResult,
    checkRequestedAt: row.check_requested_at || null,
    bridgeHeartbeatAt: row.bridge_heartbeat_at || null,
    updatedAt: row.updated_at || null
  };
}

/**
 * Converts a local monitor config + optional metadata into a Supabase device_telemetry upsert row.
 */
export function deviceConfigToRow(printerName, cfg = {}, extras = {}) {
  const safeName = String(printerName || '').trim();
  const safeCfg = cfg && typeof cfg === 'object' ? cfg : {};
  const safeExtras = extras && typeof extras === 'object' ? extras : {};

  const row = {
    printer_name: safeName,
    updated_at: safeExtras.updated_at || new Date().toISOString()
  };

  if ('ip' in safeCfg) {
    row.ip = typeof safeCfg.ip === 'string' ? safeCfg.ip : String(safeCfg.ip ?? '');
  }

  if ('autoPoll' in safeCfg) {
    row.auto_poll = safeCfg.autoPoll !== false;
  } else if ('auto_poll' in safeCfg) {
    row.auto_poll = safeCfg.auto_poll !== false;
  } else {
    row.auto_poll = true;
  }

  if (safeCfg.lastResult && typeof safeCfg.lastResult === 'object') {
    const r = safeCfg.lastResult;
    row.state = r.state ?? null;
    row.state_label = r.stateLabel ?? null;
    row.percentage = typeof r.percentage === 'number' && Number.isFinite(r.percentage)
      ? Math.round(r.percentage)
      : null;
    row.remaining_seconds = typeof r.remainingSeconds === 'number' && Number.isFinite(r.remainingSeconds)
      ? Math.round(r.remainingSeconds)
      : null;
    row.filename = typeof r.filename === 'string' ? r.filename : '';
    row.protocol = r.protocol ?? null;
    row.last_error = r.error ?? null;
    row.error_code = r.code ?? null;
    row.checked_at = r.checkedAt ?? null;
  } else if (safeCfg.lastResult === null) {
    row.state = null;
    row.state_label = null;
    row.percentage = null;
    row.remaining_seconds = null;
    row.filename = '';
    row.protocol = null;
    row.last_error = null;
    row.error_code = null;
    row.checked_at = null;
  }

  if (safeExtras.check_requested_at !== undefined) {
    row.check_requested_at = safeExtras.check_requested_at;
  } else if (safeExtras.checkRequestedAt !== undefined) {
    row.check_requested_at = safeExtras.checkRequestedAt;
  }

  if (safeExtras.bridge_heartbeat_at !== undefined) {
    row.bridge_heartbeat_at = safeExtras.bridge_heartbeat_at;
  } else if (safeExtras.bridgeHeartbeatAt !== undefined) {
    row.bridge_heartbeat_at = safeExtras.bridgeHeartbeatAt;
  }

  return row;
}

function formatSyncError(error, fallback) {
  if (!error) return fallback;
  if (typeof error === 'string') return error;
  return error.message || error.details || fallback;
}

/**
 * Fetches all rows from public.device_telemetry without throwing.
 */
export async function fetchCloudDeviceTelemetry(supabase) {
  try {
    if (!supabase || typeof supabase.from !== 'function') {
      return { ok: false, setupNeeded: false, data: [], error: 'Supabase client unavailable.' };
    }

    const { data, error } = await supabase
      .from('device_telemetry')
      .select('*')
      .order('printer_name', { ascending: true });

    if (error) {
      return {
        ok: false,
        setupNeeded: isMissingTelemetryTableError(error),
        data: [],
        error: formatSyncError(error, 'Failed to fetch cloud device telemetry.')
      };
    }

    return {
      ok: true,
      setupNeeded: false,
      data: Array.isArray(data) ? data : [],
      error: null
    };
  } catch (err) {
    return {
      ok: false,
      setupNeeded: isMissingTelemetryTableError(err),
      data: [],
      error: formatSyncError(err, 'Unexpected error fetching cloud device telemetry.')
    };
  }
}

/**
 * Upserts a row into public.device_telemetry without throwing.
 */
export async function upsertCloudDeviceTelemetry(supabase, row) {
  try {
    if (!supabase || typeof supabase.from !== 'function') {
      return { ok: false, setupNeeded: false, data: null, error: 'Supabase client unavailable.' };
    }

    if (!row || typeof row !== 'object' || !row.printer_name) {
      return { ok: false, setupNeeded: false, data: null, error: 'Missing printer_name for telemetry upsert.' };
    }

    const payload = {
      ...row,
      updated_at: row.updated_at || new Date().toISOString()
    };

    const { data, error } = await supabase
      .from('device_telemetry')
      .upsert(payload, { onConflict: 'printer_name' })
      .select()
      .maybeSingle();

    if (error) {
      return {
        ok: false,
        setupNeeded: isMissingTelemetryTableError(error),
        data: null,
        error: formatSyncError(error, 'Failed to save cloud device telemetry.')
      };
    }

    return {
      ok: true,
      setupNeeded: false,
      data: data || payload,
      error: null
    };
  } catch (err) {
    return {
      ok: false,
      setupNeeded: isMissingTelemetryTableError(err),
      data: null,
      error: formatSyncError(err, 'Unexpected error saving cloud device telemetry.')
    };
  }
}

/**
 * Clears IP and telemetry fields for a printer in Supabase (leaving ip: '' so other clients overwrite local state).
 */
export async function clearCloudDeviceTelemetry(supabase, printerName) {
  const row = deviceConfigToRow(
    printerName,
    {
      ip: '',
      autoPoll: true,
      lastResult: null
    },
    {
      check_requested_at: null,
      updated_at: new Date().toISOString()
    }
  );
  return upsertCloudDeviceTelemetry(supabase, row);
}

/**
 * Subscribes to Realtime postgres_changes on public.device_telemetry.
 * Returns an unsubscribe cleanup function. Never throws.
 */
export function subscribeCloudDeviceTelemetry(supabase, onRowChange) {
  if (!supabase || typeof supabase.channel !== 'function' || typeof onRowChange !== 'function') {
    return () => {};
  }

  let channel = null;
  try {
    const channelName = `device-telemetry-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'device_telemetry' },
        (payload) => {
          try {
            const eventType = payload?.eventType || 'UPDATE';
            const row = eventType === 'DELETE' ? payload?.old : payload?.new;
            onRowChange({
              eventType,
              row: row || null,
              oldRow: payload?.old || null,
              printerName: row?.printer_name || payload?.old?.printer_name || null
            });
          } catch {
            // Keep Realtime listener resilient to consumer callback exceptions
          }
        }
      )
      .subscribe();
  } catch {
    return () => {};
  }

  return () => {
    try {
      if (channel && typeof supabase.removeChannel === 'function') {
        supabase.removeChannel(channel);
      }
    } catch {
      // Ignore cleanup errors
    }
  };
}
