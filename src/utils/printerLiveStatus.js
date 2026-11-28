// src/utils/printerLiveStatus.js
// Direct browser-to-printer live telemetry client for Elegoo Centauri Carbon (SDCP v3.0)
// with automatic Moonraker HTTP fallback for Klipper-flashed printers.

export const DEFAULT_POLL_INTERVAL_MS = 20 * 60 * 1000; // 20 minutes
export const DEVICE_LIVE_STORAGE_KEY = 'etba3ly_device_live_configs_v1';

const SDCP_DEFAULT_PORT = 3030;
const MOONRAKER_DEFAULT_PORT = 7125;

function generateHex(length) {
  const bytes = new Uint8Array(Math.ceil(length / 2));
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, length);
}

function isValidIPv4(host) {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    if (part.length > 1 && part.startsWith('0')) return false;
    const num = Number(part);
    return num >= 0 && num <= 255;
  });
}

function isValidHostname(host) {
  if (!host || host.length > 253) return false;
  if (/^\d+(\.\d+)*$/.test(host)) {
    return isValidIPv4(host);
  }
  return /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(host);
}

/**
 * Normalizes and validates user-entered printer IP/host/URL strings.
 * Accepts "192.168.1.50", "192.168.1.50:3030", "http://192.168.1.50/", or "centauri.local".
 */
export function parsePrinterTarget(rawInput) {
  const trimmed = String(rawInput ?? '').trim();
  if (!trimmed) {
    return {
      valid: false,
      host: '',
      port: null,
      scheme: null,
      cleanDisplay: '',
      error: 'Enter your printer IP address (for example 192.168.1.50).'
    };
  }

  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      host: '',
      port: null,
      scheme: null,
      cleanDisplay: trimmed,
      error: 'Printer IP address cannot contain spaces.'
    };
  }

  const schemeMatch = trimmed.match(/^(https?|wss?):\/\//i);
  const explicitScheme = schemeMatch ? schemeMatch[1].toLowerCase() : null;
  const withoutScheme = explicitScheme ? trimmed.slice(schemeMatch[0].length) : trimmed;
  const authorityPart = withoutScheme.split(/[/?#]/)[0];
  const rawHostOnly = authorityPart.replace(/:\d+$/, '');
  if (/^\d+(?:\.\d+)*$/.test(rawHostOnly) && !isValidIPv4(rawHostOnly)) {
    return {
      valid: false,
      host: '',
      port: null,
      scheme: explicitScheme,
      cleanDisplay: trimmed,
      error: 'Enter a valid IPv4 address (e.g. 192.168.1.50) or hostname.'
    };
  }

  const parseable = explicitScheme ? trimmed : `http://${trimmed}`;

  let parsed;
  try {
    parsed = new URL(parseable);
  } catch {
    return {
      valid: false,
      host: '',
      port: null,
      scheme: explicitScheme,
      cleanDisplay: trimmed,
      error: 'Enter a valid IPv4 address (e.g. 192.168.1.50) or hostname.'
    };
  }

  const host = parsed.hostname;
  if (!isValidHostname(host)) {
    return {
      valid: false,
      host: '',
      port: null,
      scheme: explicitScheme,
      cleanDisplay: trimmed,
      error: 'Enter a valid IPv4 address (e.g. 192.168.1.50) or hostname.'
    };
  }

  let port = null;
  if (parsed.port) {
    const portNum = Number(parsed.port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return {
        valid: false,
        host: '',
        port: null,
        scheme: explicitScheme,
        cleanDisplay: trimmed,
        error: 'Port number must be between 1 and 65535.'
      };
    }
    port = portNum;
  }

  const cleanDisplay = port ? `${host}:${port}` : host;
  return {
    valid: true,
    host,
    port,
    scheme: explicitScheme,
    cleanDisplay,
    error: null
  };
}

/**
 * Builds an SDCP v3.0 status request frame (Cmd: 0).
 */
export function createSdcpStatusRequest(mainboardId = '') {
  return {
    Id: generateHex(32),
    Topic: mainboardId ? `sdcp/request/${mainboardId}` : 'sdcp/request/',
    Data: {
      Cmd: 0,
      Data: {},
      RequestID: generateHex(16),
      MainboardID: mainboardId || '',
      TimeStamp: Math.floor(Date.now() / 1000),
      From: 1
    }
  };
}

function clampPct(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function computeSdcpProgressPct(printInfo, normalizedState) {
  if (normalizedState === 'idle') return 0;
  if (normalizedState === 'completed') return 100;

  const explicitProgress = printInfo?.Progress;
  const currentTicks = Number(printInfo?.CurrentTicks);
  const totalTicks = Number(printInfo?.TotalTicks);
  const currentLayer = Number(printInfo?.CurrentLayer);
  const totalLayer = Number(printInfo?.TotalLayer);

  if (typeof explicitProgress === 'number' && Number.isFinite(explicitProgress)) {
    if (explicitProgress > 0) return clampPct(explicitProgress);
    if (!(Number.isFinite(totalTicks) && totalTicks > 0 && currentTicks > 0)) {
      if (!(Number.isFinite(totalLayer) && totalLayer > 0 && currentLayer > 0)) {
        return clampPct(explicitProgress);
      }
    }
  }

  if (Number.isFinite(totalTicks) && totalTicks > 0 && Number.isFinite(currentTicks) && currentTicks >= 0) {
    return clampPct((currentTicks / totalTicks) * 100);
  }

  if (Number.isFinite(totalLayer) && totalLayer > 0 && Number.isFinite(currentLayer) && currentLayer >= 0) {
    return clampPct((currentLayer / totalLayer) * 100);
  }

  return 0;
}

function computeSdcpRemainingSeconds(printInfo, normalizedState) {
  if (normalizedState === 'completed') return 0;
  if (normalizedState !== 'printing' && normalizedState !== 'paused') return null;

  const currentTicks = Number(printInfo?.CurrentTicks);
  const totalTicks = Number(printInfo?.TotalTicks);
  if (!Number.isFinite(totalTicks) || totalTicks <= 0) return null;

  const safeCurrent = Number.isFinite(currentTicks) && currentTicks >= 0 ? currentTicks : 0;
  return Math.max(0, Math.round(totalTicks - safeCurrent));
}

const STATE_LABELS = {
  idle: 'Idle',
  printing: 'Printing',
  paused: 'Paused',
  completed: 'Completed',
  error: 'Error',
  offline: 'Offline'
};

/**
 * Parses an incoming Elegoo SDCP WebSocket JSON message into normalized status + percentage.
 * Returns null if the message does not carry a Status block (e.g., attributes or command ack).
 */
export function parseSdcpStatusPayload(payload, checkedAt = new Date().toISOString()) {
  if (!payload || typeof payload !== 'object') return null;
  const statusObj = payload.Status || payload.Data?.Status || payload.Data?.Data?.Status;
  if (!statusObj || typeof statusObj !== 'object') return null;

  const printInfo = statusObj.PrintInfo && typeof statusObj.PrintInfo === 'object' ? statusObj.PrintInfo : {};
  const rawCurrent = statusObj.CurrentStatus;
  const currentCodes = (Array.isArray(rawCurrent) ? rawCurrent : [rawCurrent])
    .filter((v) => v !== undefined && v !== null && v !== '')
    .map((v) => Number(v))
    .filter((v) => !Number.isNaN(v));

  const printStatusRaw = printInfo.Status;
  const errorNumber = Number(printInfo.ErrorNumber || 0);

  let state;

  if (typeof printStatusRaw === 'string' && printStatusRaw.trim()) {
    const s = printStatusRaw.trim().toLowerCase();
    if (['printing', 'preparing', 'heating', 'homing', 'leveling', 'starting'].includes(s)) {
      state = 'printing';
    } else if (['pausing', 'paused'].includes(s)) {
      state = 'paused';
    } else if (['complete', 'completed', 'finished'].includes(s)) {
      state = 'completed';
    } else if (['error', 'failed'].includes(s)) {
      state = 'error';
    } else {
      state = 'idle';
    }
  } else {
    const ps = printStatusRaw !== undefined && printStatusRaw !== null && printStatusRaw !== ''
      ? Number(printStatusRaw)
      : null;

    const isCompletedProgress =
      Number(printInfo.Progress) >= 100 ||
      (Number(printInfo.TotalTicks) > 0 && Number(printInfo.CurrentTicks) >= Number(printInfo.TotalTicks));

    if (errorNumber > 0 || ps === 14) {
      state = 'error';
    } else if (ps === 5 || ps === 6) {
      state = 'paused';
    } else if (ps === 9 || (ps === 4 && isCompletedProgress)) {
      // Status 9 is STATUS_COMPLETE on CC1 firmware (100% even when PrintSpeedPct > 100 finishes with CurrentTicks < TotalTicks)
      state = 'completed';
    } else if (ps === 8) {
      // Status 8 is STATUS_STOPED (cancelled/stopped) on CC1 firmware
      state = 'idle';
    } else if (currentCodes.includes(1)) {
      // CurrentStatus [1] is machine-level Printing on Elegoo Centauri Carbon
      state = (ps === 2) ? 'paused' : 'printing';
    } else if (ps === 1 || ps === 10 || ps === 12 || ps === 13 || ps === 15 || ps === 16 || ps === 18 || ps === 19 || ps === 20 || ps === 21) {
      state = 'printing';
    } else if (currentCodes.includes(2) && printInfo.Filename) {
      state = 'printing';
    } else {
      state = 'idle';
    }
  }

  const percentage = computeSdcpProgressPct(printInfo, state);
  const remainingSeconds = computeSdcpRemainingSeconds(printInfo, state);
  return {
    ok: true,
    protocol: 'sdcp',
    state,
    stateLabel: STATE_LABELS[state],
    percentage,
    remainingSeconds,
    filename: typeof printInfo.Filename === 'string' ? printInfo.Filename : '',
    checkedAt,
    error: null,
    code: null
  };
}

/**
 * Parses a Moonraker `/printer/objects/query` response into the same normalized status shape.
 */
export function parseMoonrakerStatusPayload(payload, checkedAt = new Date().toISOString()) {
  const status = payload?.result?.status;
  if (!status || typeof status !== 'object') return null;

  const printStats = status.print_stats || {};
  const rawState = String(printStats.state || 'standby').toLowerCase().trim();

  let state;
  if (rawState === 'printing') state = 'printing';
  else if (rawState === 'paused') state = 'paused';
  else if (rawState === 'complete') state = 'completed';
  else if (rawState === 'error') state = 'error';
  else state = 'idle';

  const rawProgress = status.display_status?.progress ?? status.virtual_sdcard?.progress ?? 0;
  let percentage = 0;
  if (state === 'completed') percentage = 100;
  else if (state !== 'idle') percentage = clampPct(Number(rawProgress) * 100);

  return {
    ok: true,
    protocol: 'moonraker',
    state,
    stateLabel: STATE_LABELS[state],
    percentage,
    remainingSeconds: null,
    filename: typeof printStats.filename === 'string' ? printStats.filename : '',
    checkedAt,
    error: null,
    code: null
  };
}

function isMixedContentError(err) {
  const name = String(err?.name || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    name === 'SecurityError' ||
    msg.includes('insecure websocket') ||
    msg.includes('mixed content') ||
    msg.includes('insecure')
  );
}

function buildOfflineResult(code, error, checkedAt = new Date().toISOString()) {
  return {
    ok: false,
    protocol: null,
    state: 'offline',
    stateLabel: STATE_LABELS.offline,
    percentage: null,
    remainingSeconds: null,
    filename: '',
    checkedAt,
    code,
    error
  };
}

function probeSdcpWebSocket(wsUrl, { WebSocketImpl = globalThis.WebSocket, timeoutMs = 4000 } = {}) {
  return new Promise((resolve) => {
    if (typeof WebSocketImpl !== 'function') {
      resolve({ ok: false, code: 'NO_WS', error: 'WebSocket is not available in this browser.' });
      return;
    }

    let ws;
    let settled = false;
    let learnedMainboardId = '';
    let timeoutId = null;
    let retryCmdTimerId = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timeoutId) clearTimeout(timeoutId);
      if (retryCmdTimerId) clearTimeout(retryCmdTimerId);
      try {
        if (ws && (ws.readyState === 0 || ws.readyState === 1)) {
          ws.close();
        }
      } catch {
        // Ignore close errors
      }
      resolve(result);
    };

    try {
      ws = new WebSocketImpl(wsUrl);
    } catch (err) {
      if (isMixedContentError(err)) {
        finish({
          ok: false,
          code: 'MIXED_CONTENT',
          error: "Blocked by HTTPS Mixed Content. Allow 'Insecure content' in Chrome Site Settings for this site, or open via http://localhost."
        });
      } else {
        finish({
          ok: false,
          code: 'WS_CREATE_FAILED',
          error: err?.message || 'Could not open WebSocket connection.'
        });
      }
      return;
    }

    timeoutId = setTimeout(() => {
      finish({
        ok: false,
        code: 'TIMEOUT',
        error: 'Timed out waiting for printer response.'
      });
    }, timeoutMs);

    ws.onopen = () => {
      try {
        ws.send(JSON.stringify(createSdcpStatusRequest('')));
      } catch {
        // Ignore immediate send race
      }
      retryCmdTimerId = setTimeout(() => {
        if (!settled && ws.readyState === 1) {
          try {
            ws.send(JSON.stringify(createSdcpStatusRequest(learnedMainboardId)));
          } catch {
            // Ignore send error
          }
        }
      }, 1400);
    };

    ws.onmessage = (event) => {
      if (settled) return;
      const raw = typeof event?.data === 'string' ? event.data.trim() : '';
      if (!raw || raw === 'pong') return;

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return;
      }

      const incomingMainboardId = parsed?.MainboardID || parsed?.Data?.MainboardID || '';
      if (incomingMainboardId && !learnedMainboardId) {
        learnedMainboardId = String(incomingMainboardId);
        if (ws.readyState === 1 && !(parsed?.Status || parsed?.Data?.Status)) {
          try {
            ws.send(JSON.stringify(createSdcpStatusRequest(learnedMainboardId)));
          } catch {
            // Ignore send error
          }
        }
      }

      const statusResult = parseSdcpStatusPayload(parsed);
      if (statusResult) {
        finish(statusResult);
      }
    };

    ws.onerror = () => {
      finish({
        ok: false,
        code: 'UNREACHABLE',
        error: 'Unable to reach printer WebSocket.'
      });
    };

    ws.onclose = () => {
      if (!settled) {
        finish({
          ok: false,
          code: 'CLOSED',
          error: 'Printer closed the connection before sending status.'
        });
      }
    };
  });
}

async function probeMoonrakerHttp(httpUrl, { fetchImpl = globalThis.fetch, timeoutMs = 2500 } = {}) {
  if (typeof fetchImpl !== 'function') {
    return { ok: false, code: 'NO_FETCH', error: 'Fetch API unavailable.' };
  }

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetchImpl(
      `${httpUrl}/printer/objects/query?print_stats&virtual_sdcard&display_status`,
      controller ? { signal: controller.signal } : undefined
    );
    if (timerId) clearTimeout(timerId);
    if (!res.ok) {
      return { ok: false, code: 'HTTP_ERROR', error: `Printer HTTP ${res.status}` };
    }
    const json = await res.json();
    const parsed = parseMoonrakerStatusPayload(json);
    if (!parsed) {
      return { ok: false, code: 'INVALID_PAYLOAD', error: 'Unrecognized Moonraker response.' };
    }
    return parsed;
  } catch (err) {
    if (timerId) clearTimeout(timerId);
    if (isMixedContentError(err)) {
      return {
        ok: false,
        code: 'MIXED_CONTENT',
        error: "Blocked by HTTPS Mixed Content. Allow 'Insecure content' in Chrome Site Settings for this site, or open via http://localhost."
      };
    }
    return {
      ok: false,
      code: err?.name === 'AbortError' ? 'TIMEOUT' : 'UNREACHABLE',
      error: err?.name === 'AbortError' ? 'Printer connection timed out.' : 'Printer unreachable.'
    };
  }
}

/**
 * Queries a local printer by IP/hostname using Elegoo SDCP WebSocket (port 3030, then 80)
 * with Moonraker HTTP fallback (port 7125).
 */
export async function fetchPrinterLiveStatus(rawTarget, options = {}) {
  const checkedAt = new Date().toISOString();
  const target = parsePrinterTarget(rawTarget);
  if (!target.valid) {
    return buildOfflineResult('INVALID_IP', target.error, checkedAt);
  }

  const { host, port, scheme } = target;
  const wsScheme = scheme === 'wss' || scheme === 'https' ? 'wss' : 'ws';
  const httpScheme = scheme === 'https' || scheme === 'wss' ? 'https' : 'http';

  // If the user explicitly entered Moonraker's default port 7125, query Moonraker directly
  if (port === MOONRAKER_DEFAULT_PORT) {
    const mr = await probeMoonrakerHttp(`${httpScheme}://${host}:${port}`, options);
    if (mr.ok) return mr;
    return buildOfflineResult(mr.code, mr.error, checkedAt);
  }

  const wsCandidates = port
    ? [`${wsScheme}://${host}:${port}/websocket`]
    : [`${wsScheme}://${host}:${SDCP_DEFAULT_PORT}/websocket`, `${wsScheme}://${host}/websocket`];

  let lastFailure = null;
  for (let i = 0; i < wsCandidates.length; i += 1) {
    const candidateTimeout = i === 0 ? (options.timeoutMs ?? 4000) : 2500;
    const res = await probeSdcpWebSocket(wsCandidates[i], {
      ...options,
      timeoutMs: candidateTimeout
    });
    if (res.ok) return res;
    lastFailure = res;
    if (res.code === 'MIXED_CONTENT') {
      return buildOfflineResult(res.code, res.error, checkedAt);
    }
  }

  // Fallback to Moonraker on port 7125 when no explicit SDCP port was given
  if (!port) {
    const mrFallback = await probeMoonrakerHttp(`${httpScheme}://${host}:${MOONRAKER_DEFAULT_PORT}`, {
      ...options,
      timeoutMs: 2000
    });
    if (mrFallback.ok) return mrFallback;
    if (mrFallback.code === 'MIXED_CONTENT') {
      return buildOfflineResult(mrFallback.code, mrFallback.error, checkedAt);
    }
  }

  return buildOfflineResult(
    lastFailure?.code || 'UNREACHABLE',
    'Printer unreachable. Check power, dorm Wi-Fi, or IP address.',
    checkedAt
  );
}

export function loadDeviceLiveConfigs(storage = globalThis.localStorage) {
  try {
    if (!storage) return {};
    const raw = storage.getItem(DEVICE_LIVE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveDeviceLiveConfigs(configs, storage = globalThis.localStorage) {
  try {
    if (!storage) return;
    storage.setItem(DEVICE_LIVE_STORAGE_KEY, JSON.stringify(configs || {}));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
