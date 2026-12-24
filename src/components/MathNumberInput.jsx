// src/components/MathNumberInput.jsx
// SolidWorks-style numeric input supporting inline arithmetic equations (e.g. 600 / 2, 45 * 2.75).

import { useState, useMemo, useRef } from 'react';
import { evaluateMathExpression, formatEditableNumber } from '../utils/mathExpression.js';

export default function MathNumberInput({
  value,
  onValueChange,
  onCommit,
  onInvalid,
  allowEmpty = false,
  emptyValue = '',
  min = 0,
  max = Infinity,
  precision = 2,
  allowNegative = false,
  revertOnInvalid = false,
  commitOnEnter = false,
  autoFocus = false,
  onCancel,
  showPreviewBadge = true,
  suffix = null,
  suffixStyle = null,
  wrapperStyle = null,
  style = null,
  className = '',
  placeholder = '',
  title = '',
  id,
  name,
  disabled = false,
  'aria-label': ariaLabel
}) {
  const formatProp = (v) => {
    if (allowEmpty && (v === '' || v === null || v === undefined)) return '';
    return formatEditableNumber(v, precision);
  };

  const [draft, setDraft] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [invalidDraft, setInvalidDraft] = useState(null);
  const skipNextBlurRef = useRef(false);

  const displayedValue = isFocused
    ? draft
    : (invalidDraft !== null ? invalidDraft : formatProp(value));
  const isInvalid = invalidDraft !== null;

  const evalOptions = useMemo(
    () => ({ allowNegative, min, max, precision }),
    [allowNegative, min, max, precision]
  );

  const livePreview = useMemo(() => {
    if (!isFocused || !showPreviewBadge) return null;
    const parsed = evaluateMathExpression(draft, evalOptions);
    if (!parsed.ok || !parsed.isExpression) return null;
    return parsed.formatted;
  }, [draft, isFocused, showPreviewBadge, evalOptions]);

  const commitDraft = ({ fromEnter = false, event = null } = {}) => {
    const trimmed = draft.trim();
    if (allowEmpty && trimmed === '') {
      setDraft('');
      setInvalidDraft(null);
      onValueChange?.(emptyValue);
      onCommit?.(emptyValue);
      return true;
    }

    const parsed = evaluateMathExpression(draft, evalOptions);
    if (parsed.ok) {
      if (fromEnter && event && (parsed.isExpression || commitOnEnter)) {
        event.preventDefault();
      }
      setDraft(parsed.formatted);
      setInvalidDraft(null);
      onValueChange?.(parsed.value);
      onCommit?.(parsed.value);
      return true;
    }

    if (fromEnter && event) {
      event.preventDefault();
    }
    if (revertOnInvalid) {
      setDraft(formatProp(value));
      setInvalidDraft(null);
    } else {
      setInvalidDraft(draft);
    }
    onInvalid?.(parsed.error || 'Enter a valid number or math equation (e.g. 600 / 2)');
    return false;
  };

  const handleFocus = () => {
    setDraft(invalidDraft !== null ? invalidDraft : formatProp(value));
    setInvalidDraft(null);
    setIsFocused(true);
  };

  const handleChange = (e) => {
    const next = e.target.value;
    setDraft(next);
    if (invalidDraft !== null) setInvalidDraft(null);

    if (allowEmpty && next.trim() === '') {
      onValueChange?.(emptyValue);
      return;
    }

    const parsed = evaluateMathExpression(next, evalOptions);
    if (parsed.ok) {
      onValueChange?.(parsed.value);
    }
  };

  const handleKeyDown = (e) => {
    if (e.nativeEvent?.isComposing) return;

    if (e.key === 'Enter') {
      const ok = commitDraft({ fromEnter: true, event: e });
      if (ok && commitOnEnter) {
        skipNextBlurRef.current = true;
        e.currentTarget.blur();
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      skipNextBlurRef.current = true;
      setDraft(formatProp(value));
      setInvalidDraft(null);
      setIsFocused(false);
      e.currentTarget.blur();
      onCancel?.();
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (skipNextBlurRef.current) {
      skipNextBlurRef.current = false;
      return;
    }
    commitDraft({ fromEnter: false });
  };

  const mergedInputStyle = {
    ...(style || {}),
    width: '100%',
    boxSizing: 'border-box',
    ...(suffix ? { paddingRight: style?.paddingRight || 40 } : {}),
    ...(isInvalid ? { borderColor: '#ff3b30', outline: 'none' } : {})
  };

  return (
    <div style={{ position: 'relative', width: style?.width || '100%', ...(wrapperStyle || {}) }}>
      <input
        id={id}
        name={name}
        type="text"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        disabled={disabled}
        autoFocus={autoFocus}
        value={displayedValue}
        placeholder={placeholder}
        title={title || 'Supports math equations like 600 / 2 or 45 * 2.75 (press Enter or click away)'}
        aria-label={ariaLabel}
        aria-invalid={isInvalid || undefined}
        className={className}
        style={mergedInputStyle}
        onFocus={handleFocus}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
      />

      {suffix && (
        <span
          style={{
            position: 'absolute',
            right: 10,
            top: '50%',
            transform: 'translateY(-50%)',
            fontSize: 11,
            fontWeight: 600,
            opacity: 0.7,
            pointerEvents: 'none',
            userSelect: 'none',
            ...(suffixStyle || {})
          }}
        >
          {suffix}
        </span>
      )}

      {livePreview !== null && (
        <span
          aria-live="polite"
          style={{
            position: 'absolute',
            right: 4,
            top: -19,
            padding: '1px 7px',
            borderRadius: 6,
            background: '#0071e3',
            color: '#ffffff',
            fontSize: 10.5,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.2)',
            zIndex: 5
          }}
        >
          = {livePreview}
        </span>
      )}
    </div>
  );
}
