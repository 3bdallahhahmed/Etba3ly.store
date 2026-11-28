import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  DEFAULT_POLL_INTERVAL_MS,
  parsePrinterTarget,
  fetchPrinterLiveStatus,
  loadDeviceLiveConfigs,
  saveDeviceLiveConfigs
} from './printerLiveStatus';
import {
  isBridgeOnline,
  rowToDeviceConfig,
  deviceConfigToRow,
  fetchCloudDeviceTelemetry,
  upsertCloudDeviceTelemetry,
  clearCloudDeviceTelemetry,
  subscribeCloudDeviceTelemetry
} from './printerCloudSync';

export const BRIDGE_OFFLINE_NOTICE =
  "Dorm bridge offline — showing last saved status. Run 'npm run bridge' on dorm Wi-Fi or check via http://localhost.";

const BRIDGE_WAIT_TIMEOUT_MS = 7000;
const BRIDGE_POLL_AT_1_MS = 3000;
const BRIDGE_POLL_AT_2_MS = 6500;

function checkIsLocalSecureOrigin() {
  if (typeof window === 'undefined') return true;
  return (
    window.location.protocol !== 'https:' ||
    ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  );
}

/**
 * Manages persisted IP addresses, Supabase cross-device cloud sync,
 * dorm bridge delegation on HTTPS origins, and 20-minute polling for printers.
 */
export function usePrinterLiveMonitor(printers = [], { supabase, addToast } = {}) {
  const [devices, setDevices] = useState(() => loadDeviceLiveConfigs());
  const [checkingMap, setCheckingMap] = useState({});
  const [nextPollAtMap, setNextPollAtMap] = useState(() => {
    const initial = loadDeviceLiveConfigs();
    const now = Date.now();
    const map = {};
    Object.entries(initial).forEach(([name, cfg]) => {
      if (cfg && cfg.ip && cfg.autoPoll !== false) {
        map[name] = now + DEFAULT_POLL_INTERVAL_MS;
      }
    });
    return map;
  });
  const [cloudStatus, setCloudStatus] = useState(() => (supabase ? 'syncing' : 'idle'));
  const [bridgeNoticeMap, setBridgeNoticeMap] = useState({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  const devicesRef = useRef(devices);
  const checkingRef = useRef(checkingMap);
  const nextPollAtRef = useRef(nextPollAtMap);
  const addToastRef = useRef(addToast);
  const supabaseRef = useRef(supabase);
  const printersRef = useRef(printers);
  const pendingBridgeChecksRef = useRef({});
  const mountedRef = useRef(true);
  const didInitialPollRef = useRef(false);

  useEffect(() => {
    addToastRef.current = addToast;
  }, [addToast]);

  useEffect(() => {
    supabaseRef.current = supabase;
  }, [supabase]);

  useEffect(() => {
    printersRef.current = printers;
  }, [printers]);

  useEffect(() => {
    mountedRef.current = true;
    const pendingMap = pendingBridgeChecksRef.current;
    return () => {
      mountedRef.current = false;
      Object.values(pendingMap).forEach((entry) => {
        if (entry?.resolve) {
          entry.resolve({ cancelled: true });
        }
      });
    };
  }, []);

  // Periodic tick to re-evaluate bridge heartbeat freshness
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const persistDevices = useCallback((updater) => {
    setDevices((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      devicesRef.current = next;
      saveDeviceLiveConfigs(next);
      return next;
    });
  }, []);

  const setBridgeNotice = useCallback((printerName, message) => {
    setBridgeNoticeMap((prev) => {
      const current = prev[printerName] ?? null;
      const nextVal = message ?? null;
      if (current === nextVal) return prev;
      return { ...prev, [printerName]: nextVal };
    });
  }, []);

  const resolvePendingBridgeCheckIfReady = useCallback((printerName, cfg) => {
    const pending = pendingBridgeChecksRef.current[printerName];
    if (!pending) return;

    if (!cfg?.ip) {
      delete pendingBridgeChecksRef.current[printerName];
      pending.resolve({ cleared: true });
      return;
    }

    const checkedAtIso = cfg?.lastResult?.checkedAt;
    if (!checkedAtIso) return;
    const checkedTs = Date.parse(checkedAtIso);
    if (Number.isFinite(checkedTs) && checkedTs >= pending.requestTs) {
      delete pendingBridgeChecksRef.current[printerName];
      pending.resolve({ timedOut: false, result: cfg.lastResult });
    }
  }, []);

  const applyCloudRow = useCallback((row, eventType = 'UPDATE') => {
    const printerName = row?.printer_name;
    if (!printerName) return;

    if (eventType === 'DELETE') {
      persistDevices((prev) => {
        const next = { ...prev };
        delete next[printerName];
        return next;
      });
      nextPollAtRef.current = { ...nextPollAtRef.current, [printerName]: null };
      setNextPollAtMap((prev) => ({ ...prev, [printerName]: null }));
      setBridgeNotice(printerName, null);
      const pending = pendingBridgeChecksRef.current[printerName];
      if (pending) {
        delete pendingBridgeChecksRef.current[printerName];
        pending.resolve({ cleared: true });
      }
      return;
    }

    const cfg = rowToDeviceConfig(row);
    if (!cfg) return;

    persistDevices((prev) => ({
      ...prev,
      [printerName]: cfg
    }));

    const now = Date.now();
    if (!cfg.ip || cfg.autoPoll === false) {
      nextPollAtRef.current = { ...nextPollAtRef.current, [printerName]: null };
      setNextPollAtMap((prev) => ({ ...prev, [printerName]: null }));
    } else {
      const checkedTs = cfg.lastResult?.checkedAt ? Date.parse(cfg.lastResult.checkedAt) : NaN;
      const candidateDue = Number.isFinite(checkedTs)
        ? checkedTs + DEFAULT_POLL_INTERVAL_MS
        : now + DEFAULT_POLL_INTERVAL_MS;
      const safeDue = candidateDue > now ? candidateDue : now + DEFAULT_POLL_INTERVAL_MS;
      nextPollAtRef.current = { ...nextPollAtRef.current, [printerName]: safeDue };
      setNextPollAtMap((prev) => ({ ...prev, [printerName]: safeDue }));
    }

    if (cfg.lastResult && cfg.ip) {
      const checkedTs = cfg.lastResult.checkedAt ? Date.parse(cfg.lastResult.checkedAt) : NaN;
      if (Number.isFinite(checkedTs)) {
        const pending = pendingBridgeChecksRef.current[printerName];
        if (!pending || checkedTs >= pending.requestTs) {
          setBridgeNotice(printerName, null);
        }
      }
    } else if (!cfg.ip) {
      setBridgeNotice(printerName, null);
    }

    resolvePendingBridgeCheckIfReady(printerName, cfg);
  }, [persistDevices, resolvePendingBridgeCheckIfReady, setBridgeNotice]);

  const applyCloudRows = useCallback((rows = []) => {
    if (!Array.isArray(rows) || rows.length === 0) return;

    const nextPollUpdates = {};
    const now = Date.now();

    persistDevices((prev) => {
      const next = { ...prev };
      rows.forEach((row) => {
        const printerName = row?.printer_name;
        if (!printerName) return;
        const cfg = rowToDeviceConfig(row);
        if (!cfg) return;

        next[printerName] = cfg;
        if (!cfg.ip || cfg.autoPoll === false) {
          nextPollUpdates[printerName] = null;
        } else {
          const checkedTs = cfg.lastResult?.checkedAt ? Date.parse(cfg.lastResult.checkedAt) : NaN;
          const candidateDue = Number.isFinite(checkedTs)
            ? checkedTs + DEFAULT_POLL_INTERVAL_MS
            : now + DEFAULT_POLL_INTERVAL_MS;
          nextPollUpdates[printerName] = candidateDue > now ? candidateDue : now + DEFAULT_POLL_INTERVAL_MS;
        }
      });
      return next;
    });

    if (Object.keys(nextPollUpdates).length > 0) {
      nextPollAtRef.current = { ...nextPollAtRef.current, ...nextPollUpdates };
      setNextPollAtMap((prev) => ({ ...prev, ...nextPollUpdates }));
    }

    rows.forEach((row) => {
      const printerName = row?.printer_name;
      if (!printerName) return;
      const cfg = rowToDeviceConfig(row);
      if (!cfg) return;
      if (!cfg.ip) {
        setBridgeNotice(printerName, null);
      } else if (cfg.lastResult?.checkedAt) {
        const pending = pendingBridgeChecksRef.current[printerName];
        const checkedTs = Date.parse(cfg.lastResult.checkedAt);
        if (!pending || (Number.isFinite(checkedTs) && checkedTs >= pending.requestTs)) {
          setBridgeNotice(printerName, null);
        }
      }
      resolvePendingBridgeCheckIfReady(printerName, cfg);
    });
  }, [persistDevices, resolvePendingBridgeCheckIfReady, setBridgeNotice]);

  const syncRowToCloud = useCallback(async (row) => {
    const client = supabaseRef.current;
    if (!client) return { ok: false, setupNeeded: false, data: null, error: null };
    const res = await upsertCloudDeviceTelemetry(client, row);
    if (!mountedRef.current) return res;
    if (res.ok) {
      setCloudStatus((prev) => (prev === 'ready' ? prev : 'ready'));
    } else if (res.setupNeeded) {
      setCloudStatus('setup_needed');
    }
    return res;
  }, []);

  const checkPrinter = useCallback(async (
    printerName,
    overrideIp = null,
    { isAuto = false, forceDirect = false } = {}
  ) => {
    const current = devicesRef.current[printerName] || {};
    const rawIp = overrideIp !== null ? overrideIp : (current.ip || '');
    const parsed = parsePrinterTarget(rawIp);

    if (!parsed.valid) {
      return { ok: false, error: parsed.error };
    }

    const cleanIp = parsed.cleanDisplay;
    const autoPoll = current.autoPoll !== false;

    persistDevices((prev) => ({
      ...prev,
      [printerName]: {
        ...(prev[printerName] || {}),
        ip: cleanIp,
        autoPoll
      }
    }));

    if (checkingRef.current[printerName]) {
      return { ok: false, error: 'Check already in progress.' };
    }

    checkingRef.current = { ...checkingRef.current, [printerName]: true };
    setCheckingMap((prev) => ({ ...prev, [printerName]: true }));
    setBridgeNotice(printerName, null);

    try {
      const isLocalSecure = checkIsLocalSecureOrigin();

      if (isLocalSecure || forceDirect) {
        const client = supabaseRef.current;
        if (client) {
          const preRow = deviceConfigToRow(printerName, { ip: cleanIp, autoPoll });
          await syncRowToCloud(preRow);
        }

        const result = await fetchPrinterLiveStatus(cleanIp);
        if (!mountedRef.current) return result;

        const nextCfg = {
          ...(devicesRef.current[printerName] || {}),
          ip: cleanIp,
          autoPoll: devicesRef.current[printerName]?.autoPoll !== false,
          lastResult: result
        };

        persistDevices((prev) => ({
          ...prev,
          [printerName]: {
            ...(prev[printerName] || {}),
            ip: cleanIp,
            autoPoll: prev[printerName]?.autoPoll !== false,
            lastResult: result
          }
        }));

        if (client) {
          const fullRow = deviceConfigToRow(printerName, nextCfg);
          await syncRowToCloud(fullRow);
        }

        if (devicesRef.current[printerName]?.autoPoll !== false) {
          const nextAt = Date.now() + DEFAULT_POLL_INTERVAL_MS;
          nextPollAtRef.current = { ...nextPollAtRef.current, [printerName]: nextAt };
          setNextPollAtMap((prev) => ({ ...prev, [printerName]: nextAt }));
        }

        if (!isAuto && addToastRef.current) {
          if (result.ok) {
            addToastRef.current(`${printerName}: ${result.stateLabel} (${result.percentage}%)`, 'success');
          } else {
            addToastRef.current(`${printerName}: ${result.error}`, 'error');
          }
        }

        return result;
      }

      // HTTPS origin without forceDirect: delegate via Supabase dorm bridge (never open ws:// automatically)
      const client = supabaseRef.current;
      if (!client) {
        setBridgeNotice(printerName, BRIDGE_OFFLINE_NOTICE);
        return { ok: false, bridgeOffline: true, error: BRIDGE_OFFLINE_NOTICE };
      }

      const nowIso = new Date().toISOString();
      const requestTs = Date.parse(nowIso);
      const reqRow = deviceConfigToRow(
        printerName,
        { ip: cleanIp, autoPoll },
        { check_requested_at: nowIso }
      );
      const reqRes = await syncRowToCloud(reqRow);
      if (!mountedRef.current) return { ok: false, error: 'Component unmounted.' };

      if (!reqRes.ok) {
        if (reqRes.setupNeeded) {
          setCloudStatus('setup_needed');
        } else {
          setCloudStatus('error');
        }
        if (!isAuto && addToastRef.current) {
          addToastRef.current(`${printerName}: ${reqRes.error || 'Could not reach cloud sync.'}`, 'error');
        }
        return { ok: false, error: reqRes.error || 'Could not reach cloud sync.' };
      }

      const waitOutcome = await new Promise((resolve) => {
        let settled = false;
        let poll1Id = null;
        let poll2Id = null;
        let timeoutId = null;

        const finish = (outcome) => {
          if (settled) return;
          settled = true;
          if (poll1Id) clearTimeout(poll1Id);
          if (poll2Id) clearTimeout(poll2Id);
          if (timeoutId) clearTimeout(timeoutId);
          if (pendingBridgeChecksRef.current[printerName]?.resolve === finish) {
            delete pendingBridgeChecksRef.current[printerName];
          }
          resolve(outcome);
        };

        pendingBridgeChecksRef.current[printerName] = { requestTs, resolve: finish };

        const pollCloudNow = async () => {
          const activeClient = supabaseRef.current;
          if (!activeClient || settled) return;
          const fetchRes = await fetchCloudDeviceTelemetry(activeClient);
          if (fetchRes.ok && Array.isArray(fetchRes.data)) {
            applyCloudRows(fetchRes.data);
          }
        };

        poll1Id = setTimeout(pollCloudNow, BRIDGE_POLL_AT_1_MS);
        poll2Id = setTimeout(pollCloudNow, BRIDGE_POLL_AT_2_MS);
        timeoutId = setTimeout(() => finish({ timedOut: true }), BRIDGE_WAIT_TIMEOUT_MS);
      });

      if (!mountedRef.current || waitOutcome?.cancelled || waitOutcome?.cleared) {
        return { ok: false, error: 'Check cancelled.' };
      }

      if (!waitOutcome?.timedOut && waitOutcome?.result) {
        const result = waitOutcome.result;
        if (devicesRef.current[printerName]?.autoPoll !== false) {
          const nextAt = Date.now() + DEFAULT_POLL_INTERVAL_MS;
          nextPollAtRef.current = { ...nextPollAtRef.current, [printerName]: nextAt };
          setNextPollAtMap((prev) => ({ ...prev, [printerName]: nextAt }));
        }

        if (!isAuto && addToastRef.current) {
          if (result.ok) {
            addToastRef.current(`${printerName}: ${result.stateLabel} (${result.percentage}%)`, 'success');
          } else {
            addToastRef.current(`${printerName}: ${result.error}`, 'error');
          }
        }
        return result;
      }

      // Bridge did not respond in 7s: preserve existing lastResult and show notice
      setBridgeNotice(printerName, BRIDGE_OFFLINE_NOTICE);
      if (!isAuto && addToastRef.current) {
        addToastRef.current(`${printerName}: Dorm bridge offline. Showing last saved status.`, 'info');
      }
      return { ok: false, bridgeOffline: true, error: BRIDGE_OFFLINE_NOTICE };
    } finally {
      checkingRef.current = { ...checkingRef.current, [printerName]: false };
      if (mountedRef.current) {
        setCheckingMap((prev) => ({ ...prev, [printerName]: false }));
      }
    }
  }, [applyCloudRows, persistDevices, setBridgeNotice, syncRowToCloud]);

  const handleCloudFetchResult = useCallback((res, { isInitial = false } = {}) => {
    if (!mountedRef.current) return res;

    if (res.ok) {
      applyCloudRows(res.data);
      setCloudStatus('ready');
      if (isInitial && !didInitialPollRef.current && checkIsLocalSecureOrigin()) {
        didInitialPollRef.current = true;
        setTimeout(() => {
          if (!mountedRef.current) return;
          printersRef.current.forEach((printerName) => {
            const cfg = devicesRef.current[printerName];
            if (cfg?.ip && cfg.autoPoll !== false) {
              checkPrinter(printerName, cfg.ip, { isAuto: true });
            }
          });
        }, 150);
      }
      return res;
    }

    if (res.setupNeeded) {
      setCloudStatus('setup_needed');
    } else {
      setCloudStatus('error');
    }

    if (isInitial && !didInitialPollRef.current && checkIsLocalSecureOrigin()) {
      didInitialPollRef.current = true;
      setTimeout(() => {
        if (!mountedRef.current) return;
        printersRef.current.forEach((printerName) => {
          const cfg = devicesRef.current[printerName];
          if (cfg?.ip && cfg.autoPoll !== false) {
            checkPrinter(printerName, cfg.ip, { isAuto: true });
          }
        });
      }, 150);
    }

    return res;
  }, [applyCloudRows, checkPrinter]);

  const retryCloudSync = useCallback(async () => {
    const client = supabaseRef.current;
    if (!client) {
      setCloudStatus('idle');
      return { ok: false, setupNeeded: false, data: [], error: 'Supabase client unavailable.' };
    }
    setCloudStatus('syncing');
    const res = await fetchCloudDeviceTelemetry(client);
    return handleCloudFetchResult(res, { isInitial: false });
  }, [handleCloudFetchResult]);

  // Initial Supabase cloud sync on mount
  useEffect(() => {
    if (!supabase) return undefined;
    let cancelled = false;
    fetchCloudDeviceTelemetry(supabase).then((res) => {
      if (cancelled || !mountedRef.current) return;
      handleCloudFetchResult(res, { isInitial: true });
    });
    return () => {
      cancelled = true;
    };
  }, [supabase, handleCloudFetchResult]);

  // Supabase Realtime channel while cloud sync is ready
  useEffect(() => {
    if (!supabase || cloudStatus !== 'ready') return undefined;
    return subscribeCloudDeviceTelemetry(supabase, ({ eventType, row }) => {
      if (!mountedRef.current || !row) return;
      applyCloudRow(row, eventType);
    });
  }, [supabase, cloudStatus, applyCloudRow]);

  const setPrinterIp = useCallback((printerName, rawIp) => {
    const parsed = parsePrinterTarget(rawIp);
    if (!parsed.valid) return false;
    const cleanIp = parsed.cleanDisplay;
    const prevIp = devicesRef.current[printerName]?.ip || '';
    if (cleanIp === prevIp) return true;

    const autoPoll = devicesRef.current[printerName]?.autoPoll !== false;
    persistDevices((prev) => ({
      ...prev,
      [printerName]: {
        ...(prev[printerName] || {}),
        ip: cleanIp,
        autoPoll
      }
    }));

    if (autoPoll) {
      const nextAt = Date.now() + DEFAULT_POLL_INTERVAL_MS;
      nextPollAtRef.current = { ...nextPollAtRef.current, [printerName]: nextAt };
      setNextPollAtMap((prev) => ({ ...prev, [printerName]: nextAt }));
    }

    if (supabaseRef.current) {
      syncRowToCloud(deviceConfigToRow(printerName, { ip: cleanIp, autoPoll }));
    }

    return true;
  }, [persistDevices, syncRowToCloud]);

  const setPrinterAutoPoll = useCallback((printerName, enabled) => {
    const nextEnabled = Boolean(enabled);
    persistDevices((prev) => ({
      ...prev,
      [printerName]: {
        ...(prev[printerName] || {}),
        ip: prev[printerName]?.ip || '',
        autoPoll: nextEnabled
      }
    }));

    const currentIp = devicesRef.current[printerName]?.ip || '';
    const hasIp = Boolean(currentIp);
    const nextAt = nextEnabled && hasIp ? Date.now() + DEFAULT_POLL_INTERVAL_MS : null;
    nextPollAtRef.current = { ...nextPollAtRef.current, [printerName]: nextAt };
    setNextPollAtMap((prev) => ({ ...prev, [printerName]: nextAt }));

    if (supabaseRef.current) {
      syncRowToCloud(deviceConfigToRow(printerName, { ip: currentIp, autoPoll: nextEnabled }));
    }
  }, [persistDevices, syncRowToCloud]);

  const clearPrinterIp = useCallback((printerName) => {
    const pending = pendingBridgeChecksRef.current[printerName];
    if (pending) {
      delete pendingBridgeChecksRef.current[printerName];
      pending.resolve({ cleared: true });
    }

    persistDevices((prev) => {
      const next = { ...prev };
      delete next[printerName];
      return next;
    });
    nextPollAtRef.current = { ...nextPollAtRef.current, [printerName]: null };
    setNextPollAtMap((prev) => ({ ...prev, [printerName]: null }));
    setBridgeNotice(printerName, null);

    const client = supabaseRef.current;
    if (client) {
      clearCloudDeviceTelemetry(client, printerName).then((res) => {
        if (!mountedRef.current) return;
        if (res.ok) {
          setCloudStatus((prev) => (prev === 'ready' ? prev : 'ready'));
        } else if (res.setupNeeded) {
          setCloudStatus('setup_needed');
        }
      });
    }
  }, [persistDevices, setBridgeNotice]);

  // Initial local check (when no supabase) + 20-minute interval scheduler
  useEffect(() => {
    let initialTimer = null;
    if (!supabase && !didInitialPollRef.current) {
      didInitialPollRef.current = true;
      initialTimer = setTimeout(() => {
        if (!checkIsLocalSecureOrigin()) return;
        printers.forEach((printerName) => {
          const cfg = devicesRef.current[printerName];
          if (cfg?.ip && cfg.autoPoll !== false) {
            checkPrinter(printerName, cfg.ip, { isAuto: true });
          }
        });
      }, 150);
    }

    const runDuePolls = () => {
      const now = Date.now();
      printers.forEach((printerName) => {
        const cfg = devicesRef.current[printerName];
        if (!cfg?.ip || cfg.autoPoll === false || checkingRef.current[printerName]) return;
        const dueAt = nextPollAtRef.current[printerName] || 0;
        if (now >= dueAt) {
          checkPrinter(printerName, cfg.ip, { isAuto: true });
        }
      });
    };

    const schedulerId = setInterval(runDuePolls, 30000);
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        runDuePolls();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      if (initialTimer) clearTimeout(initialTimer);
      clearInterval(schedulerId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, [printers, supabase, checkPrinter]);

  const bridgeOnlineMap = useMemo(() => {
    let latestHeartbeat = null;
    let latestMs = -Infinity;
    Object.values(devices).forEach((cfg) => {
      if (!cfg?.bridgeHeartbeatAt) return;
      const ms = Date.parse(cfg.bridgeHeartbeatAt);
      if (Number.isFinite(ms) && ms > latestMs) {
        latestMs = ms;
        latestHeartbeat = cfg.bridgeHeartbeatAt;
      }
    });

    const map = {};
    printers.forEach((printerName) => {
      const cfg = devices[printerName];
      const hb = cfg?.bridgeHeartbeatAt || latestHeartbeat;
      map[printerName] = isBridgeOnline(hb, nowMs);
    });
    return map;
  }, [printers, devices, nowMs]);

  return {
    devices,
    checkingMap,
    nextPollAtMap,
    cloudStatus,
    bridgeOnlineMap,
    bridgeNoticeMap,
    retryCloudSync,
    checkPrinter,
    setPrinterIp,
    setPrinterAutoPoll,
    clearPrinterIp
  };
}
