"use client";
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

export function coatFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return COATS[h % COATS.length];
}

export default function HorseArt({
  silk, trim, name, coat, running = false, size = 120, you = false, tired = false, flip = false,
}: {
  silk: string; trim: string; name: string; coat?: number; running?: boolean; size?: number; you?: boolean; tired?: boolean; flip?: boolean;
}) {
  // A chosen coat wins; older entries without one fall back to a colour worked out from the name.
  const c = coat !== undefined && COATS[coat] ? COATS[coat] : coatFor(name || "horse");
  const cls = `horse ${running ? "running" : "idle"} ${tired ? "tired" : ""}`;
  return (
    <svg className={cls} width={size} height={size * 0.8} viewBox="0 0 125 100" style={flip ? { transform: "scaleX(-1)" } : undefined} aria-label={name}>
      {you && <ellipse cx="60" cy="94" rx="44" ry="6" fill="#ffc94d" opacity="0.7" />}
      <ellipse cx="60" cy="94" rx="36" ry="4.5" fill="#000" opacity="0.18" className="shadow" />
      <g className="legs-back">
        <g className="leg leg-a"><rect x="34" y="56" width="6" height="30" rx="3" fill={c.dark} /><rect x="33" y="84" width="8" height="5" rx="2" fill="#2b211a" /></g>
        <g className="leg leg-b"><rect x="78" y="56" width="6" height="30" rx="3" fill={c.dark} /><rect x="77" y="84" width="8" height="5" rx="2" fill="#2b211a" /></g>
      </g>
      <g className="horse-body">
        {/* tail */}
        <path className="tail" d="M28 48 C 14 44, 8 58, 12 70 C 16 62, 20 58, 30 56 Z" fill={c.dark} />
        {/* body */}
        <ellipse cx="58" cy="52" rx="32" ry="17" fill={c.body} />
        {/* neck and head */}
        <path d="M76 46 C 82 30, 88 22, 96 18 L 104 26 C 98 32, 92 44, 86 58 Z" fill={c.body} />
        <ellipse cx="104" cy="26" rx="14" ry="8.5" transform="rotate(28 104 26)" fill={c.body} />
        <ellipse cx="113" cy="32" rx="5" ry="4" fill={c.dark} opacity="0.5" />
        <circle cx="111" cy="31" r="1.2" fill="#2b211a" />
        <path d="M95 13 L 98 4 L 101 15 Z" fill={c.body} stroke={c.dark} strokeWidth="1" />
        <circle cx="103" cy="22" r="2.2" fill="#fff" />
        <circle cx="103.6" cy="22.3" r="1.3" fill="#2b211a" />
        {/* mane */}
        <path className="mane" d="M94 14 C 88 18, 84 24, 80 32 C 78 38, 76 42, 74 46 L 79 46 C 82 38, 86 30, 92 22 Z" fill={c.dark} />
        {/* bridle */}
        <path d="M100 18 L 112 34" stroke="#3b2a1a" strokeWidth="1.5" />
        <path d="M100 28 C 90 34, 82 38, 74 40" stroke="#3b2a1a" strokeWidth="1" fill="none" />
        {/* saddle cloth */}
        <rect x="44" y="36" width="26" height="18" rx="4" fill={silk} stroke="#3b2a1a" strokeWidth="1.2" />
        <rect x="44" y="47" width="26" height="4" fill={trim} />
        {/* jockey */}
        <g className="jockey">
          <path d="M54 38 C 54 28, 62 22, 70 22 L 74 30 C 68 32, 64 36, 64 40 Z" fill={silk} stroke="#3b2a1a" strokeWidth="1.2" />
          <path d="M60 30 L 68 26" stroke={trim} strokeWidth="3" strokeLinecap="round" />
          <path d="M70 28 L 82 36" stroke={silk} strokeWidth="4" strokeLinecap="round" />
          <circle cx="83" cy="37" r="2.2" fill="#f2c8a0" />
          <circle cx="74" cy="17" r="5.5" fill="#f2c8a0" stroke="#3b2a1a" strokeWidth="1" />
          <path d="M68 16 C 68 9, 80 9, 80 15 L 84 16 L 68 17 Z" fill={trim} stroke="#3b2a1a" strokeWidth="1" />
          <circle cx="74" cy="10.5" r="1.6" fill={silk} />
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
