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

export type Look = { hat?: string; mane?: string; cloth?: string; breed?: string };
// The Unicorn turns the whole horse white, mane and tail included, and puts a horn on its forehead.
const UNICORN = { name: "Unicorn", body: "#fdfbff", dark: "#e4deec" };
const MANES: Record<string, string> = { "mane-gold": "#f2c14e", "mane-mint": "#7fd8b5" };

export function coatFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return COATS[h % COATS.length];
}

// Props: gear a horse carries in the race, from its trait card. Each one is drawn on the horse,
// and skis and spring shoes change how it moves.
export type PropId = "skis" | "umbrella" | "kite" | "lantern" | "shades" | "springs" | "horseshoes" | "bedazzler" | "poster";

// Rhinestones for the bedazzler: [x, y, colour].
const GEMS: [number, number, string][] = [
  [32, 50, "#ff8fd0"], [37, 58, "#8fe3ff"], [44, 63, "#fff"], [52, 66, "#ffd76b"], [61, 67, "#ff8fd0"], [70, 65, "#8fe3ff"],
  [78, 60, "#fff"], [84, 53, "#ffd76b"], [88, 44, "#ff8fd0"], [86, 36, "#8fe3ff"], [91, 30, "#fff"], [95, 24, "#ffd76b"],
];

function Coil({ x }: { x: number }) {
  return <path d={`M${x} 89 l 5 1.6 l -5 1.6 l 5 1.6 l -5 1.6 l 5 1.6`} stroke="#7d8a96" strokeWidth="1.9" fill="none" strokeLinecap="round" />;
}

function HorseArt({
  silk, trim, name, coat, look, running = false, size = 120, you = false, tired = false, flip = false, prop, props, snow = false,
}: {
  silk: string; trim: string; name: string; coat?: number; look?: Look; running?: boolean; size?: number; you?: boolean; tired?: boolean; flip?: boolean;
  prop?: PropId | string; props?: (PropId | string)[]; snow?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  // A horse on a streak carries every prop it has kept, all drawn at once.
  const held = new Set([...(props ?? []), ...(prop ? [prop] : [])]);
  const has = (id: string) => held.has(id);
  // A chosen coat wins; older entries without one fall back to a colour worked out from the name.
  const unicorn = look?.breed === "hat-unicorn";
  const c = unicorn ? UNICORN : coat !== undefined && COATS[coat] ? COATS[coat] : coatFor(name || "horse");
  // Tack-shop cosmetics: a mane colour (also used for the tail), a hat for the jockey, a saddle cloth pattern.
  const rainbow = look?.mane === "mane-rainbow";
  const mane = rainbow ? `url(#rb${uid})` : (look?.mane && MANES[look.mane]) || (unicorn ? "#f6f2fb" : c.dark);
  const cls = `horse ${running ? "running" : "idle"} ${tired ? "tired" : ""} ${has("skis") ? "sliding" : ""} ${has("springs") ? "bouncing" : ""}`;
  const hoof = has("horseshoes") ? `url(#dh${uid})` : unicorn ? "#c9bfd6" : "#2b211a";
  const springs = has("springs");
  return (
    <svg className={cls} width={size} height={size * 0.8} viewBox="0 0 125 100" style={flip ? { transform: "scaleX(-1)" } : undefined} aria-label={name}>
      <defs>
        {rainbow && (
          <linearGradient id={`rb${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ff5f6d" /><stop offset="0.25" stopColor="#ffc371" /><stop offset="0.5" stopColor="#7ee081" />
            <stop offset="0.75" stopColor="#5ab4ff" /><stop offset="1" stopColor="#b57bff" />
          </linearGradient>
        )}
        {has("horseshoes") && (
          <linearGradient id={`dh${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" /><stop offset="0.45" stopColor="#9fe8ff" /><stop offset="1" stopColor="#3fb6e8" />
          </linearGradient>
        )}
        {has("lantern") && (
          <radialGradient id={`lg${uid}`}>
            <stop offset="0" stopColor="#fff3a8" stopOpacity="0.9" /><stop offset="1" stopColor="#ffd84d" stopOpacity="0" />
          </radialGradient>
        )}
      </defs>
      {you && <ellipse cx="60" cy="94" rx="44" ry="6" fill="#ffc94d" opacity="0.7" />}
      <ellipse cx="60" cy="94" rx="36" ry="4.5" fill="#000" opacity="0.18" className="shadow" />
      {has("skis") && running && snow && (
        <g className="spray" fill="#fff" stroke="#cfe0ef" strokeWidth="0.5">
          <circle cx="16" cy="88" r="3" /><circle cx="10" cy="85" r="2.2" /><circle cx="5" cy="89" r="1.6" />
        </g>
      )}
      <g className="rig">
      {has("kite") && (
        <g className="kite-wrap">
          <path d="M83 37 Q 52 22 16 4" stroke="#6b4a1a" strokeWidth="0.6" fill="none" />
          <g className="kite">
            <path d="M16 -14 L 25 -3 L 16 8 L 7 -3 Z" fill="#ff6b6b" stroke="#3b2a1a" strokeWidth="0.9" />
            <path d="M16 -14 L 16 8 M7 -3 L 25 -3" stroke="#ffe066" strokeWidth="0.9" />
            <path d="M16 8 q -3 4 0 7 q 3 3 0 7" stroke="#5ab4ff" strokeWidth="1.2" fill="none" />
          </g>
        </g>
      )}
      {has("skis") && (
        <path d="M14 89 L 96 89 Q 104 89 106 83.5 L 108.5 84.5 Q 106 92 96 92 L 14 92 Q 12 90.5 14 89 Z" fill="#d6453d" stroke="#3b2a1a" strokeWidth="0.9" />
      )}
      <g className="legs-back">
        <g className="leg leg-a"><rect x="34" y="56" width="6" height="30" rx="3" fill={c.dark} /><rect x="33" y="84" width="8" height="5" rx="2" fill={hoof} />{springs && <Coil x={34.5} />}</g>
        <g className="leg leg-b"><rect x="78" y="56" width="6" height="30" rx="3" fill={c.dark} /><rect x="77" y="84" width="8" height="5" rx="2" fill={hoof} />{springs && <Coil x={78.5} />}</g>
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
        {has("shades") && (
          <g>
            <path d="M97 17.5 L 100.4 20.4" stroke="#1d1d1f" strokeWidth="1.1" strokeLinecap="round" />
            <ellipse cx="104" cy="21.6" rx="4" ry="3.1" fill="#1d1d1f" />
            <path d="M102.2 20.2 L 104.2 19.6" stroke="#fff" strokeWidth="0.8" strokeLinecap="round" opacity="0.8" />
          </g>
        )}
        {/* mane and forelock */}
        <path className="mane" d="M94 14 C 88 18, 84 24, 80 32 C 78 38, 76 42, 74 46 L 79 46 C 82 38, 86 30, 92 22 Z" fill={mane} />
        <path d="M97 14 C 99 15, 100 17, 99.5 19.5 C 98 18, 96.5 16.5, 95.5 15 Z" fill={mane} />
        {unicorn && (
          <g>
            <path d="M100 16.2 L 110.5 0.5 L 104.6 18.2 Z" fill="#fff6d6" stroke="#c9a227" strokeWidth="0.8" strokeLinejoin="round" />
            <path d="M101.6 14.6 L 105 16.4 M103.6 11.4 L 106.4 12.8 M105.6 8.2 L 107.7 9.2 M107.6 5 L 109 5.7" stroke="#e6b84a" strokeWidth="0.9" strokeLinecap="round" />
          </g>
        )}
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
        {has("poster") && (
          <g>
            <path d="M44 40 L 40 41 M44 51 L 40 51" stroke="#3b2a1a" strokeWidth="1" />
            <rect x="26" y="37" width="15" height="19" rx="1" fill="#fff8e7" stroke="#6b4a1a" strokeWidth="1.2" />
            <g>
              {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={27.4 + i * 2.5} y="38.4" width="2.5" height="2.5" fill={i % 2 ? "#fff" : "#1f4fa8"} />)}
              {[0, 1, 2, 3, 4].map((i) => <rect key={`b${i}`} x={27.4 + i * 2.5} y="40.9" width="2.5" height="2.5" fill={i % 2 ? "#1f4fa8" : "#fff"} />)}
            </g>
            <path d="M29 53 C 30 49, 33 47, 36 47 L 37.5 44.5 L 38.5 47.5 C 38.5 50, 37 52, 35 53 Z" fill="#b5521b" />
            <text x="33.5" y="55.4" fontSize="2.4" textAnchor="middle" fill="#1f4fa8" fontWeight="700">BIG RED</text>
          </g>
        )}
        {has("bedazzler") && (
          <g className="gems">
            {GEMS.map(([x, y, col], i) => (
              <circle key={i} cx={x} cy={y} r="1.5" fill={col} stroke="#9a7bb8" strokeWidth="0.4" style={{ animationDelay: `${(i % 4) * 0.3}s` }} />
            ))}
          </g>
        )}
        {/* jockey */}
        <g className="jockey">
          <path d="M54 38 C 54 28, 62 22, 70 22 L 74 30 C 68 32, 64 36, 64 40 Z" fill={silk} stroke="#3b2a1a" strokeWidth="1.2" />
          <path d="M60 30 L 68 26" stroke={trim} strokeWidth="3" strokeLinecap="round" />
          <path d="M70 28 L 82 36" stroke={silk} strokeWidth="4" strokeLinecap="round" />
          <circle cx="83" cy="37" r="2.2" fill="#f2c8a0" />
          <circle cx="74" cy="17" r="5.5" fill="#f2c8a0" stroke="#3b2a1a" strokeWidth="1" />
          {!look?.hat && (
            <g>
              <path d="M68 16 C 68 9, 80 9, 80 15 L 84 16 L 68 17 Z" fill={trim} stroke="#3b2a1a" strokeWidth="1" />
              <circle cx="74" cy="10.5" r="1.6" fill={silk} />
            </g>
          )}
          {look?.hat === "hat-top" && (
            <g><rect x="69.5" y="3" width="9" height="9" rx="1" fill="#1d1d1f" stroke="#3b2a1a" strokeWidth="0.6" /><rect x="66.5" y="11" width="15" height="2.4" rx="1.2" fill="#1d1d1f" /><rect x="69.5" y="8.6" width="9" height="1.8" fill="#c0392b" /></g>
          )}
          {look?.hat === "hat-crown" && (
            <g><path d="M68.5 13.2 L 69 5 L 71.8 9 L 74 3.5 L 76.2 9 L 79 5 L 79.5 13.2 Z" fill="#f5c542" stroke="#a8740a" strokeWidth="0.8" /><circle cx="74" cy="11" r="1" fill="#e63946" /><circle cx="70.8" cy="11.4" r="0.7" fill="#2a9d8f" /><circle cx="77.2" cy="11.4" r="0.7" fill="#2a9d8f" /></g>
          )}
          {look?.hat === "hat-flower" && (
            <g>
              {[69, 74, 79].map((x) => (
                <g key={x}><circle cx={x} cy={x === 74 ? 11 : 12.5} r="2.4" fill="#fff" stroke="#ddd" strokeWidth="0.4" /><circle cx={x} cy={x === 74 ? 11 : 12.5} r="1" fill="#f7c600" /></g>
              ))}
            </g>
          )}
          <path d="M56 40 L 58 52" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
          {has("umbrella") && (
            <g>
              <path d="M82 37 L 82 -4" stroke="#3b2a1a" strokeWidth="1.2" />
              <path d="M82 37 q 0 2.5 -2.2 2.5" stroke="#3b2a1a" strokeWidth="1.2" fill="none" />
              <path d="M64 -3 Q 82 -22 100 -3 Q 95.5 -6.5 91 -3 Q 86.5 -6.5 82 -3 Q 77.5 -6.5 73 -3 Q 68.5 -6.5 64 -3 Z" fill="#7b5cff" stroke="#3b2a1a" strokeWidth="1" />
              <path d="M82 -13.5 Q 77 -9 73 -3 M82 -13.5 Q 87 -9 91 -3" stroke="#ffe066" strokeWidth="1" fill="none" />
            </g>
          )}
          {has("skis") && <path d="M82 37 L 60 88" stroke="#8a8f96" strokeWidth="1.1" strokeLinecap="round" />}
          {has("lantern") && (
            <g>
              <path d="M83 37 L 113 -4" stroke="#6b4a1a" strokeWidth="1.2" strokeLinecap="round" />
              <path d="M113 -4 L 113 0" stroke="#3b2a1a" strokeWidth="0.8" />
              <circle className="glow" cx="113" cy="5" r="11" fill={`url(#lg${uid})`} />
              <rect x="109.5" y="0" width="7" height="9.5" rx="1.6" fill="#ffcf4d" stroke="#6b4a1a" strokeWidth="0.9" />
              <path d="M109.5 3 L 116.5 3 M109.5 6.5 L 116.5 6.5" stroke="#c0392b" strokeWidth="0.7" />
            </g>
          )}
        </g>
      </g>
      <g className="legs-front">
        <g className="leg leg-b"><rect x="40" y="58" width="6" height="28" rx="3" fill={c.body} /><rect x="39" y="84" width="8" height="5" rx="2" fill={hoof} />{springs && <Coil x={40.5} />}</g>
        <g className="leg leg-a"><rect x="72" y="58" width="6" height="28" rx="3" fill={c.body} /><rect x="71" y="84" width="8" height="5" rx="2" fill={hoof} />{springs && <Coil x={72.5} />}</g>
      </g>
      {has("skis") && (
        <path d="M22 89.5 L 102 89.5 Q 110 89.5 112 84 L 114.5 85 Q 112 92.5 102 92.5 L 22 92.5 Q 20 91 22 89.5 Z" fill="#ef5a50" stroke="#3b2a1a" strokeWidth="0.9" />
      )}
      {has("horseshoes") && (
        <g className="gems" fill="#fff">
          {[37, 81, 43, 75].map((x, i) => <path key={x} d={`M${x} 82 l 0.8 1.8 1.8 0.8 -1.8 0.8 -0.8 1.8 -0.8 -1.8 -1.8 -0.8 1.8 -0.8 Z`} style={{ animationDelay: `${i * 0.25}s` }} />)}
        </g>
      )}
      </g>
      {tired && <text x="98" y="8" fontSize="11" className="sweat">💦</text>}
    </svg>
  );
}

export default memo(HorseArt);
