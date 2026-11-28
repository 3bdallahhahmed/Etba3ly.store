import { useState, useEffect, useRef, useCallback } from 'react';
import {
  DEFAULT_POLL_INTERVAL_MS,
  parsePrinterTarget,
  fetchPrinterLiveStatus,
  loadDeviceLiveConfigs,
  saveDeviceLiveConfigs
} from './printerLiveStatus';

/**
 * Manages persisted IP addresses, on-demand status checks, and 20-minute
 * background polling for printers in the AdminDashboard.
 */
export function usePrinterLiveMonitor(printers = [], { addToast } = {}) {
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

  const devicesRef = useRef(devices);
  const checkingRef = useRef(checkingMap);
  const nextPollAtRef = useRef(nextPollAtMap);
  const addToastRef = useRef(addToast);

  useEffect(() => {
    devicesRef.current = devices;
  }, [devices]);

  useEffect(() => {
    checkingRef.current = checkingMap;
  }, [checkingMap]);

  useEffect(() => {
    nextPollAtRef.current = nextPollAtMap;
  }, [nextPollAtMap]);

  useEffect(() => {
    addToastRef.current = addToast;
  }, [addToast]);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const persistDevices = useCallback((updater) => {
    setDevices((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      devicesRef.current = next;
      saveDeviceLiveConfigs(next);
      return next;
    });
  }, []);

  const checkPrinter = useCallback(async (printerName, overrideIp = null, { isAuto = false } = {}) => {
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

    try {
      const result = await fetchPrinterLiveStatus(cleanIp);
      if (!mountedRef.current) return result;

      persistDevices((prev) => ({
        ...prev,
        [printerName]: {
          ...(prev[printerName] || {}),
          ip: cleanIp,
          autoPoll: prev[printerName]?.autoPoll !== false,
          lastResult: result
        }
      }));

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
    } finally {
      checkingRef.current = { ...checkingRef.current, [printerName]: false };
      if (mountedRef.current) {
        setCheckingMap((prev) => ({ ...prev, [printerName]: false }));
      }
    }
  }, [persistDevices]);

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
    return true;
  }, [persistDevices]);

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

    const hasIp = Boolean(devicesRef.current[printerName]?.ip);
    const nextAt = nextEnabled && hasIp ? Date.now() + DEFAULT_POLL_INTERVAL_MS : null;
    nextPollAtRef.current = { ...nextPollAtRef.current, [printerName]: nextAt };
    setNextPollAtMap((prev) => ({ ...prev, [printerName]: nextAt }));
  }, [persistDevices]);

  const clearPrinterIp = useCallback((printerName) => {
    persistDevices((prev) => {
      const next = { ...prev };
      delete next[printerName];
      return next;
    });
    nextPollAtRef.current = { ...nextPollAtRef.current, [printerName]: null };
    setNextPollAtMap((prev) => ({ ...prev, [printerName]: null }));
  }, [persistDevices]);

  // Initial silent check for any saved IPs with autoPoll enabled + 20-minute interval check
  const didInitialPollRef = useRef(false);
  useEffect(() => {
    let initialTimer = null;
    if (!didInitialPollRef.current) {
      didInitialPollRef.current = true;
      initialTimer = setTimeout(() => {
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
  }, [printers, checkPrinter]);

  return {
    devices,
    checkingMap,
    nextPollAtMap,
    checkPrinter,
    setPrinterIp,
    setPrinterAutoPoll,
    clearPrinterIp
  };
}
