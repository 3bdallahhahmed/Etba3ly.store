import { useState, useEffect, useRef, useId } from 'react';
import { parsePrinterTarget } from '../utils/printerLiveStatus';

function formatClockTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatNextCountdown(nextPollAt, nowMs) {
  if (!nextPollAt) return '';
  const diffMin = Math.min(20, Math.max(1, Math.ceil((nextPollAt - nowMs) / 60000)));
  return `Next in ${diffMin}m`;
}

export default function DeviceLiveTelemetry({
  printerName,
  printerLabel,
  deviceConfig,
  isChecking = false,
  nextPollAt = null,
  cloudStatus = 'idle',
  bridgeOnline = false,
  bridgeNotice = null,
  onCheck,
  onSaveIp,
  onToggleAutoPoll,
  onClear,
  theme,
  isAppleDark = false,
  isMobile = false
}) {
  const savedIp = deviceConfig?.ip || '';
  const autoPoll = deviceConfig?.autoPoll !== false;
  const lastResult = deviceConfig?.lastResult || null;

  const [draftIp, setDraftIp] = useState(savedIp);
  const [prevSavedIp, setPrevSavedIp] = useState(savedIp);
  const [touched, setTouched] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [announcement, setAnnouncement] = useState('');

  const inputRef = useRef(null);
  const uid = useId();
  const inputId = `printer-ip-${uid}`;
  const hintId = `printer-ip-hint-${uid}`;
  const errorId = `printer-ip-error-${uid}`;

  // Sync draft when savedIp changes externally (e.g., Clear action)
  if (savedIp !== prevSavedIp) {
    setPrevSavedIp(savedIp);
    setDraftIp(savedIp);
    setValidationError('');
    setTouched(false);
  }

  // Refresh "Next in Xm" ticker once every 30s while auto-poll is active
  useEffect(() => {
    if (!autoPoll || !savedIp || !nextPollAt) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, [autoPoll, savedIp, nextPollAt]);

  const handleInputChange = (e) => {
    const nextVal = e.target.value;
    setDraftIp(nextVal);
    if (validationError) {
      if (!nextVal.trim() || parsePrinterTarget(nextVal).valid) {
        setValidationError('');
      }
    }
  };

  const handleInputBlur = () => {
    setTouched(true);
    const trimmed = draftIp.trim();
    if (!trimmed) {
      setValidationError('');
      return;
    }
    const parsed = parsePrinterTarget(trimmed);
    if (!parsed.valid) {
      setValidationError(parsed.error);
    } else {
      setValidationError('');
      if (onSaveIp) {
        onSaveIp(printerName, parsed.cleanDisplay);
      }
      setDraftIp(parsed.cleanDisplay);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTouched(true);
    const parsed = parsePrinterTarget(draftIp);
    if (!parsed.valid) {
      setValidationError(parsed.error);
      inputRef.current?.focus();
      setAnnouncement(`${printerLabel}: ${parsed.error}`);
      return;
    }
    setValidationError('');
    setDraftIp(parsed.cleanDisplay);
    const res = await onCheck(printerName, parsed.cleanDisplay);
    if (res?.ok) {
      setAnnouncement(`${printerLabel}: ${res.stateLabel}, ${res.percentage}%`);
    } else if (res?.error) {
      setAnnouncement(`${printerLabel}: ${res.error}`);
    }
  };

  const handleClear = () => {
    setDraftIp('');
    setValidationError('');
    setTouched(false);
    if (onClear) {
      onClear(printerName);
    }
    setAnnouncement(`${printerLabel} IP cleared.`);
    inputRef.current?.focus();
  };

  const handleToggleAutoPoll = () => {
    const trimmed = draftIp.trim();
    if (trimmed) {
      const parsed = parsePrinterTarget(trimmed);
      if (parsed.valid && onSaveIp) {
        onSaveIp(printerName, parsed.cleanDisplay);
        setDraftIp(parsed.cleanDisplay);
      }
    }
    onToggleAutoPoll(printerName, !autoPoll);
  };

  const handleDirectLanCheck = async () => {
    const parsed = parsePrinterTarget(savedIp || draftIp);
    if (!parsed.valid || !onCheck) return;
    setValidationError('');
    setDraftIp(parsed.cleanDisplay);
    const res = await onCheck(printerName, parsed.cleanDisplay, { forceDirect: true });
    if (res?.ok) {
      setAnnouncement(`${printerLabel}: ${res.stateLabel}, ${res.percentage}%`);
    } else if (res?.error) {
      setAnnouncement(`${printerLabel}: ${res.error}`);
    }
  };

  const hasClearableIp = Boolean(savedIp || draftIp.trim());
  const canDirectLan = Boolean(savedIp || parsePrinterTarget(draftIp).valid);
  const showValidationError = Boolean(validationError && (touched || draftIp.trim()));
  const describedBy = showValidationError ? `${hintId} ${errorId}` : hintId;

  // Determine visual badge & progress bar colors
  const state = lastResult?.state || null;
  let stateColor = theme.textSecondary;
  let pillBg = isAppleDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)';
  let barColor = theme.accent;

  if (state === 'printing') {
    stateColor = theme.statusOrange;
    pillBg = isAppleDark ? 'rgba(255, 159, 10, 0.16)' : 'rgba(255, 149, 0, 0.12)';
    barColor = theme.statusOrange;
  } else if (state === 'idle' || state === 'completed') {
    stateColor = theme.statusGreen;
    pillBg = isAppleDark ? 'rgba(48, 209, 88, 0.16)' : 'rgba(52, 199, 89, 0.12)';
    barColor = theme.statusGreen;
  } else if (state === 'paused') {
    stateColor = '#af52de';
    pillBg = 'rgba(175, 82, 222, 0.14)';
    barColor = '#af52de';
  } else if (state === 'error' || state === 'offline') {
    stateColor = theme.statusRed;
    pillBg = isAppleDark ? 'rgba(255, 69, 58, 0.16)' : 'rgba(255, 59, 48, 0.1)';
    barColor = theme.statusRed;
  }

  const hasNumericPct = typeof lastResult?.percentage === 'number';
  const progressValue = isChecking && !hasNumericPct ? undefined : (hasNumericPct ? lastResult.percentage : 0);
  const trackColor = isAppleDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)';
  const checkedClock = formatClockTime(lastResult?.checkedAt);
  const countdownText = autoPoll && savedIp && nextPollAt ? formatNextCountdown(nextPollAt, nowMs) : '';

  return (
    <div style={{
      borderTop: `1px solid ${theme.borderSubtle}`,
      paddingTop: 14,
      display: 'flex',
      flexDirection: isMobile ? 'column' : 'row',
      alignItems: isMobile ? 'stretch' : 'center',
      justifyContent: 'space-between',
      gap: isMobile ? 14 : 24
    }}>
      {/* Left: IP Entry & Refresh Controls */}
      <form
        noValidate
        onSubmit={handleSubmit}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          flex: isMobile ? '1 1 auto' : '0 1 440px',
          minWidth: 0
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <label
            htmlFor={inputId}
            style={{
              fontSize: 11,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              color: theme.textSecondary
            }}
          >
            Printer Wi-Fi IP
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {cloudStatus === 'ready' && (
              <span style={{
                fontSize: 10.5,
                fontWeight: 600,
                padding: '2px 7px',
                borderRadius: 980,
                background: isAppleDark ? 'rgba(41, 151, 255, 0.14)' : 'rgba(0, 113, 227, 0.08)',
                color: theme.accent
              }}>
                Cloud Sync
              </span>
            )}
            {cloudStatus === 'ready' && bridgeOnline && (
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 10.5,
                fontWeight: 600,
                padding: '2px 7px',
                borderRadius: 980,
                background: isAppleDark ? 'rgba(48, 209, 88, 0.14)' : 'rgba(52, 199, 89, 0.1)',
                color: theme.statusGreen
              }}>
                <span style={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  background: theme.statusGreen,
                  flexShrink: 0
                }} />
                <span>Bridge: Online</span>
              </span>
            )}
            <span id={hintId} style={{ fontSize: 11, color: theme.textMuted }}>
              Elegoo Centauri Carbon LAN IP
            </span>
          </div>
        </div>

        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8
        }}>
          <input
            ref={inputRef}
            id={inputId}
            name="printerIp"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
            placeholder="e.g. 192.168.1.50"
            value={draftIp}
            onChange={handleInputChange}
            onBlur={handleInputBlur}
            aria-invalid={showValidationError ? 'true' : 'false'}
            aria-describedby={describedBy}
            className={`device-ip-input ${showValidationError ? 'user-invalid-fallback' : ''}`}
            style={{
              flex: '1 1 160px',
              minWidth: 140,
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 10,
              border: `1px solid ${showValidationError ? theme.statusRed : theme.border}`,
              background: isAppleDark ? 'rgba(255, 255, 255, 0.05)' : '#f8f8fa',
              color: theme.text,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              fontSize: isMobile ? 16 : 13.5,
              boxSizing: 'border-box'
            }}
          />

          <button
            type="submit"
            disabled={isChecking}
            className="device-live-btn"
            style={{
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 10,
              border: 'none',
              background: theme.accent,
              color: '#ffffff',
              fontSize: 13,
              fontWeight: 600,
              cursor: isChecking ? 'wait' : 'pointer',
              opacity: isChecking ? 0.75 : 1,
              flexShrink: 0,
              transition: 'opacity 0.15s ease'
            }}
          >
            {isChecking ? 'Checking...' : 'Check'}
          </button>

          <button
            type="button"
            aria-pressed={autoPoll}
            onClick={handleToggleAutoPoll}
            title="Automatically fetch printer status every 20 minutes while this dashboard is open"
            className="device-live-btn"
            style={{
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 10,
              border: `1px solid ${autoPoll ? theme.accent : theme.border}`,
              background: autoPoll
                ? (isAppleDark ? 'rgba(41, 151, 255, 0.16)' : 'rgba(0, 113, 227, 0.08)')
                : theme.buttonSecondaryBg,
              color: autoPoll ? theme.accent : theme.textSecondary,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              flexShrink: 0
            }}
          >
            <span style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: autoPoll ? theme.accent : theme.textMuted,
              flexShrink: 0
            }} />
            <span>Auto 20m: {autoPoll ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            disabled={!hasClearableIp}
            onClick={handleClear}
            className="device-live-btn"
            style={{
              minHeight: 44,
              padding: '0 10px',
              borderRadius: 10,
              border: `1px solid ${theme.border}`,
              background: 'transparent',
              color: theme.textSecondary,
              fontSize: 12,
              fontWeight: 500,
              cursor: hasClearableIp ? 'pointer' : 'default',
              opacity: hasClearableIp ? 1 : 0.4,
              flexShrink: 0,
              transition: 'opacity 0.15s ease'
            }}
          >
            Clear
          </button>
        </div>

        <div
          id={errorId}
          hidden={!showValidationError}
          style={{
            fontSize: 12,
            color: theme.statusRed,
            fontWeight: 500,
            marginTop: 2
          }}
        >
          Error: {validationError}
        </div>
      </form>

      {/* Right: Live State, Percentage & Progress Bar */}
      <div style={{
        flex: isMobile ? '1 1 auto' : '0 1 320px',
        minWidth: isMobile ? 0 : 250,
        display: 'flex',
        flexDirection: 'column',
        gap: 8
      }}>
        {lastResult || isChecking ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '4px 10px',
                borderRadius: 980,
                background: pillBg,
                color: stateColor,
                fontSize: 12,
                fontWeight: 600
              }}>
                <span style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: stateColor,
                  flexShrink: 0
                }} />
                <span>{isChecking && !lastResult ? 'Checking' : (lastResult?.stateLabel || 'Idle')}</span>
              </span>

              <span style={{
                fontSize: 20,
                fontWeight: 700,
                color: hasNumericPct ? theme.text : theme.textSecondary,
                fontVariantNumeric: 'tabular-nums',
                letterSpacing: '-0.02em'
              }}>
                {hasNumericPct ? `${lastResult.percentage}%` : '—'}
              </span>
            </div>

            <progress
              className="device-live-progress"
              max={100}
              value={progressValue}
              aria-label={`${printerLabel} print progress`}
              style={{
                '--progress-bar-fill': barColor,
                '--progress-bar-track': trackColor
              }}
            />

            <div style={{
              fontSize: 11.5,
              color: lastResult?.ok === false ? theme.statusRed : theme.textSecondary,
              lineHeight: 1.4
            }}>
              {lastResult?.ok === false ? (
                <span>
                  {lastResult.error}
                  {checkedClock ? ` (Checked ${checkedClock})` : ''}
                </span>
              ) : (
                <span>
                  {checkedClock ? `Updated ${checkedClock}` : 'Checking printer...'}
                  {countdownText ? ` · ${countdownText}` : ''}
                </span>
              )}
            </div>
          </>
        ) : (
          <div style={{
            fontSize: 12,
            color: theme.textSecondary,
            lineHeight: 1.45
          }}>
            Enter your printer IP above and click Check to read Idle or Printing state and progress percentage.
          </div>
        )}

        {bridgeNotice && (
          <div style={{
            padding: '8px 10px',
            borderRadius: 8,
            border: `1px solid ${isAppleDark ? 'rgba(255, 159, 10, 0.3)' : 'rgba(255, 149, 0, 0.28)'}`,
            background: isAppleDark ? 'rgba(255, 159, 10, 0.1)' : 'rgba(255, 149, 0, 0.08)',
            fontSize: 11.5,
            color: theme.text,
            lineHeight: 1.4,
            display: 'flex',
            flexDirection: 'column',
            gap: 6
          }}>
            <span>{bridgeNotice}</span>
            {canDirectLan && (
              <div>
                <button
                  type="button"
                  disabled={isChecking}
                  onClick={handleDirectLanCheck}
                  className="device-live-btn"
                  style={{
                    minHeight: 30,
                    padding: '0 10px',
                    borderRadius: 7,
                    border: `1px solid ${theme.border}`,
                    background: theme.buttonSecondaryBg,
                    color: theme.text,
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: isChecking ? 'wait' : 'pointer',
                    opacity: isChecking ? 0.7 : 1
                  }}
                >
                  Direct LAN
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Screen Reader Polite Status Region */}
      <div className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </div>
    </div>
  );
}
