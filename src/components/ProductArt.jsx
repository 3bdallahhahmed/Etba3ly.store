import { useId } from 'react';

/**
 * Geometric product illustrations used as fallback when a store item has
 * neither real photos nor layered 3D renders.
 */
const buildArt = (c, d, c2) => ({
  tag: (
    <>
      <circle cx="60" cy="34" r="9" fill="none" stroke="currentColor" strokeWidth="4" />
      <rect x="22" y="44" width="76" height="40" rx="12" fill={c} opacity="0.9" />
      <rect x="34" y="58" width="52" height="6" rx="3" fill={d} opacity="0.85" />
      <rect x="40" y="68" width="40" height="5" rx="2.5" fill={d} opacity="0.55" />
    </>
  ),
  sphere: (
    <>
      <circle cx="60" cy="18" r="7" fill="none" stroke="currentColor" strokeWidth="4" />
      <circle cx="60" cy="62" r="34" fill={c} opacity="0.9" />
      {c2 ? (
        <>
          <path d="M26 62a34 34 0 0 0 68 0z" fill={c2} />
          <rect x="26" y="59" width="68" height="6" fill="#1F2023" />
          <circle cx="60" cy="62" r="9" fill="#1F2023" />
          <circle cx="60" cy="62" r="5.5" fill={c2} />
        </>
      ) : (
        <path d="M26 62a34 34 0 0 0 68 0z" fill="currentColor" opacity="0.18" />
      )}
      <circle cx="48" cy="48" r="7" fill={d} opacity="0.35" />
    </>
  ),
  tumbler: (
    <>
      <circle cx="56" cy="16" r="7" fill="none" stroke="currentColor" strokeWidth="4" />
      <rect x="36" y="26" width="40" height="10" rx="4" fill="currentColor" opacity="0.6" />
      <path d="M38 36h36l-5 60H43z" fill={c} opacity="0.9" />
      <path d="M74 46h8a8 8 0 0 1 8 8v14a8 8 0 0 1-8 8h-9" fill="none" stroke={c} strokeWidth="6" />
      <rect x="66" y="18" width="4" height="12" rx="2" fill="currentColor" opacity="0.6" />
    </>
  ),
  soundwave: (
    <>
      <circle cx="18" cy="60" r="7" fill="none" stroke="currentColor" strokeWidth="4" />
      <rect x="28" y="38" width="84" height="44" rx="12" fill={c} opacity="0.9" />
      {[10, 22, 30, 16, 26, 34, 18, 28, 12, 24, 20].map((h, i) => (
        <rect key={i} x={36 + i * 6.6} y={60 - h / 2} width="3.6" height={h} rx="1.8" fill={d} opacity="0.9" />
      ))}
    </>
  ),
  sword: (
    <>
      <path d="M20 14 C 44 30, 66 52, 80 74 L 76 77 C 61 56, 40 34, 18 17 Z" fill={c} />
      <path d="M20 14 C 44 30, 66 52, 80 74" fill="none" stroke="#fff" strokeWidth="1.2" opacity="0.45" />
      <ellipse cx="80" cy="78" rx="9" ry="5" transform="rotate(-50 80 78)" fill={c2 || c} />
      <ellipse cx="80" cy="78" rx="9" ry="5" transform="rotate(-50 80 78)" fill="none" stroke="#000" strokeWidth="1" opacity="0.35" />
      <path d="M82 80 L 100 104 L 95 108 L 77 84 Z" fill={c2 || c} />
      {[0, 1, 2, 3].map((i) => (
        <path key={i} d={`M${83 + i * 4.2} ${84 + i * 5.4} l -4 3.4`} stroke={d} strokeWidth="1.4" opacity="0.45" />
      ))}
      <rect x="96" y="104" width="6" height="5" rx="1.5" transform="rotate(-50 99 106)" fill={c2 || c} />
    </>
  ),
  holster: (
    <>
      <path d="M58 30h30a6 6 0 0 1 6 6v52a10 10 0 0 1-10 10H66a8 8 0 0 1-8-8z" fill={c} opacity="0.95" />
      <rect x="62" y="40" width="26" height="4" rx="2" fill={d} opacity="0.35" />
      <path d="M24 30h40v12H44v6a4 4 0 0 1-4 4h-4l-4 18H22l4-22h-2z" fill={c} />
      <path d="M24 30h40v12H44v6a4 4 0 0 1-4 4h-4l-4 18H22l4-22h-2z" fill="#000" opacity="0.35" />
      <rect x="26" y="33" width="34" height="3" rx="1.5" fill={d} opacity="0.4" />
      <circle cx="20" cy="22" r="6" fill="none" stroke="currentColor" strokeWidth="3.5" />
      <line x1="24" y1="26" x2="28" y2="30" stroke="currentColor" strokeWidth="3" />
    </>
  ),
  cube: (
    <>
      <path d="M60 20l34 18v40L60 96 26 78V38z" fill={c} opacity="0.85" />
      <path d="M60 58l34-20M60 58L26 38M60 58v38" stroke={d} strokeWidth="2" opacity="0.6" fill="none" />
    </>
  ),
});

const luma = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 128;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
};
const isLight = (hex) => luma(hex) > 200;
const isDark = (hex) => luma(hex) < 60;

export default function ProductArt({ art = 'cube', size = 120, color = 'var(--accent)', color2 = null }) {
  const rawUid = useId();
  const safeUid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const lightId = `art-light-${safeUid}`;
  const darkId = `art-dark-${safeUid}`;
  const light = isLight(color);
  const ART = buildArt(color, light ? '#1A1A1A' : '#fff', color2);

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ color: 'var(--text-primary)', transition: 'color 0.3s ease' }}
    >
      <defs>
        <filter id={lightId}>
          <feDropShadow dx="0" dy="0" stdDeviation="0.8" floodColor="#000" floodOpacity="0.45" />
        </filter>
        <filter id={darkId}>
          <feDropShadow dx="0" dy="0" stdDeviation="1.2" floodColor="#fff" floodOpacity="0.4" />
        </filter>
      </defs>
      <g filter={light ? `url(#${lightId})` : isDark(color) ? `url(#${darkId})` : undefined}>
        {ART[art] || ART.cube}
      </g>
    </svg>
  );
}
