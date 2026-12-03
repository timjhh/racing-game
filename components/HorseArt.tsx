"use client";
import { memo, useId } from "react";
// A cartoon racehorse with its jockey, drawn in SVG. Silks colour the jockey and saddle cloth.

export const COATS = [
  { name: "Bay", body: "#a0652f", dark: "#5b3415" },
  { name: "Chestnut", body: "#c4743a", dark: "#8a3f17" },
  { name: "Grey", body: "#d9d4cc", dark: "#8f8a82" },
  { name: "Palomino", body: "#e8c27a", dark: "#f7ecd2" },
  { name: "Black", body: "#3d332e", dark: "#1a1513" },
  { name: "White", body: "#f1ebe1", dark: "#c9b9a5" },
  { name: "Brown", body: "#8a5a3c", dark: "#2e1d12" },
];

export type Look = { hat?: string; mane?: string; cloth?: string };
const MANES: Record<string, string> = { "mane-gold": "#f2c14e", "mane-mint": "#7fd8b5" };

export function coatFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return COATS[h % COATS.length];
}

function HorseArt({
  silk, trim, name, coat, look, running = false, size = 120, you = false, tired = false, flip = false,
}: {
  silk: string; trim: string; name: string; coat?: number; look?: Look; running?: boolean; size?: number; you?: boolean; tired?: boolean; flip?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  // A chosen coat wins; older entries without one fall back to a colour worked out from the name.
  const c = coat !== undefined && COATS[coat] ? COATS[coat] : coatFor(name || "horse");
  // Tack-shop cosmetics: a mane colour (also used for the tail), a hat for the jockey, a saddle cloth pattern.
  const rainbow = look?.mane === "mane-rainbow";
  const mane = rainbow ? `url(#rb${uid})` : (look?.mane && MANES[look.mane]) || c.dark;
  const cls = `horse ${running ? "running" : "idle"} ${tired ? "tired" : ""}`;
  return (
    <svg className={cls} width={size} height={size * 0.8} viewBox="0 0 125 100" style={flip ? { transform: "scaleX(-1)" } : undefined} aria-label={name}>
      {rainbow && (
        <defs>
          <linearGradient id={`rb${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ff5f6d" /><stop offset="0.25" stopColor="#ffc371" /><stop offset="0.5" stopColor="#7ee081" />
            <stop offset="0.75" stopColor="#5ab4ff" /><stop offset="1" stopColor="#b57bff" />
          </linearGradient>
        </defs>
      )}
      {you && <ellipse cx="60" cy="94" rx="44" ry="6" fill="#ffc94d" opacity="0.7" />}
      <ellipse cx="60" cy="94" rx="36" ry="4.5" fill="#000" opacity="0.18" className="shadow" />
      <g className="legs-back">
        <g className="leg leg-a"><rect x="34" y="56" width="6" height="30" rx="3" fill={c.dark} /><rect x="33" y="84" width="8" height="5" rx="2" fill="#2b211a" /></g>
        <g className="leg leg-b"><rect x="78" y="56" width="6" height="30" rx="3" fill={c.dark} /><rect x="77" y="84" width="8" height="5" rx="2" fill="#2b211a" /></g>
      </g>
      <g className="horse-body">
        {/* tail */}
        <path className="tail" d="M28 48 C 14 44, 8 58, 12 70 C 16 62, 20 58, 30 56 Z" fill={mane} />
        {/* body */}
        <ellipse cx="58" cy="52" rx="32" ry="17" fill={c.body} />
        {/* neck and head */}
        <path d="M76 46 C 82 30, 88 22, 96 18 L 104 26 C 98 32, 92 44, 86 58 Z" fill={c.body} />
        <path d="M92 14 L 93 5 L 97 14 Z" fill={c.dark} />
        <ellipse cx="104" cy="26" rx="14" ry="8.5" transform="rotate(28 104 26)" fill={c.body} />
        <ellipse cx="112.5" cy="31.5" rx="6" ry="5" transform="rotate(28 112.5 31.5)" fill={c.dark} opacity="0.35" />
        <ellipse cx="114.5" cy="30.5" rx="1.3" ry="0.9" fill="#2b211a" />
        <path d="M110 36 C 112 37.5, 114 37.5, 116 36" stroke="#2b211a" strokeWidth="0.9" fill="none" strokeLinecap="round" />
        <path d="M96 14 L 99 3 L 102 15 Z" fill={c.body} stroke={c.dark} strokeWidth="1" />
        <path d="M98 12 L 99 6.5 L 100.5 12.5 Z" fill="#f0a8a0" opacity="0.7" />
        {/* eye, clear of the tack */}
        <ellipse cx="103.6" cy="21.4" rx="2.4" ry="2.6" fill="#fff" />
        <circle cx="104.1" cy="21.8" r="1.5" fill="#2b211a" />
        <circle cx="104.6" cy="21.1" r="0.5" fill="#fff" />
        <path d="M101.2 19.6 C 102.4 18.3, 104.6 18.2, 106 19.4" stroke="#2b211a" strokeWidth="0.8" fill="none" strokeLinecap="round" />
        {/* mane and forelock */}
        <path className="mane" d="M94 14 C 88 18, 84 24, 80 32 C 78 38, 76 42, 74 46 L 79 46 C 82 38, 86 30, 92 22 Z" fill={mane} />
        <path d="M97 14 C 99 15, 100 17, 99.5 19.5 C 98 18, 96.5 16.5, 95.5 15 Z" fill={mane} />
        {/* bridle: cheek strap behind the eye, noseband and bit at the mouth */}
        <path d="M96.5 17 L 104 34" stroke="#3b2a1a" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M105.8 35.4 L 112.6 22.4" stroke="#3b2a1a" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="107.6" cy="35.4" r="1.6" fill="none" stroke="#c9a227" strokeWidth="1.1" />
        <path d="M106.4 35.6 C 98 39, 90 39, 84 37.5" stroke="#3b2a1a" strokeWidth="1" fill="none" />
        {/* saddle cloth */}
        <rect x="44" y="36" width="26" height="18" rx="4" fill={silk} stroke="#3b2a1a" strokeWidth="1.2" />
        <rect x="44" y="47" width="26" height="4" fill={trim} />
        {look?.cloth === "cloth-stars" && (
          <g fill="#ffe066" stroke="#b8860b" strokeWidth="0.4">
            <path d="M50 39.5 l1 2.2 2.4.2 -1.8 1.6 .6 2.3 -2.2-1.3 -2.2 1.3 .6-2.3 -1.8-1.6 2.4-.2Z" />
            <path d="M63 40.5 l.8 1.8 2 .2 -1.5 1.3 .5 1.9 -1.8-1 -1.8 1 .5-1.9 -1.5-1.3 2-.2Z" />
          </g>
        )}
        {look?.cloth === "cloth-hearts" && (
          <g fill="#ff6fa5" stroke="#a3214f" strokeWidth="0.4">
            <path d="M51 45 c-3-2.2-3.6-4.2-2.2-5.2 1-.7 2-.2 2.2.6 .2-.8 1.2-1.3 2.2-.6 1.4 1 .8 3-2.2 5.2Z" />
            <path d="M63 44.5 c-2.6-1.9-3.1-3.6-1.9-4.5 .9-.6 1.7-.2 1.9.5 .2-.7 1-1.1 1.9-.5 1.2.9 .7 2.6-1.9 4.5Z" />
          </g>
        )}
        {/* jockey */}
        <g className="jockey">
          <path d="M54 38 C 54 28, 62 22, 70 22 L 74 30 C 68 32, 64 36, 64 40 Z" fill={silk} stroke="#3b2a1a" strokeWidth="1.2" />
          <path d="M60 30 L 68 26" stroke={trim} strokeWidth="3" strokeLinecap="round" />
          <path d="M70 28 L 82 36" stroke={silk} strokeWidth="4" strokeLinecap="round" />
          <circle cx="83" cy="37" r="2.2" fill="#f2c8a0" />
          <circle cx="74" cy="17" r="5.5" fill="#f2c8a0" stroke="#3b2a1a" strokeWidth="1" />
          <path d="M68 16 C 68 9, 80 9, 80 15 L 84 16 L 68 17 Z" fill={trim} stroke="#3b2a1a" strokeWidth="1" />
          <circle cx="74" cy="10.5" r="1.6" fill={silk} />
          {look?.hat === "hat-top" && (
            <g><rect x="69.5" y="1" width="9" height="8" rx="1" fill="#1d1d1f" /><rect x="66.5" y="8" width="15" height="2.4" rx="1.2" fill="#1d1d1f" /><rect x="69.5" y="6" width="9" height="1.8" fill="#c0392b" /></g>
          )}
          {look?.hat === "hat-crown" && (
            <path d="M68.5 10 L 69 2 L 71.8 6 L 74 0.5 L 76.2 6 L 79 2 L 79.5 10 Z" fill="#f5c542" stroke="#a8740a" strokeWidth="0.8" />
          )}
          {look?.hat === "hat-flower" && (
            <g>
              {[69, 74, 79].map((x) => (
                <g key={x}><circle cx={x} cy="9" r="2.4" fill="#fff" stroke="#ddd" strokeWidth="0.4" /><circle cx={x} cy="9" r="1" fill="#f7c600" /></g>
              ))}
            </g>
          )}
          <path d="M56 40 L 58 52" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
        </g>
      </g>
      <g className="legs-front">
        <g className="leg leg-b"><rect x="40" y="58" width="6" height="28" rx="3" fill={c.body} /><rect x="39" y="84" width="8" height="5" rx="2" fill="#2b211a" /></g>
        <g className="leg leg-a"><rect x="72" y="58" width="6" height="28" rx="3" fill={c.body} /><rect x="71" y="84" width="8" height="5" rx="2" fill="#2b211a" /></g>
      </g>
      {tired && <text x="98" y="8" fontSize="11" className="sweat">💦</text>}
    </svg>
  );
}

export default memo(HorseArt);
