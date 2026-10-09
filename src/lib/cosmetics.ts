// Prebuilt profile cosmetics. All are pure CSS animations (no downloads).
export type Decoration = { id: string; name: string; kind: "spin" | "pulse" | "dash" | "orbit" | "crest"; colors: string[] };
export type Nameplate = { id: string; name: string; kind: "shimmer" | "wave" | "glow" | "etched"; colors: string[] };
export type Effect = { id: string; name: string; kind: "fall" | "rise" | "twinkle" | "aurora" | "scan" | "runes" | "dragon" | "veil"; glyph?: string | undefined; colors: string[] };

const d = (id: string, name: string, kind: Decoration["kind"], ...colors: string[]): Decoration => ({ id, name, kind, colors });
export const DECORATIONS: Decoration[] = [
  d("dragon-crest", "Dragon Crest", "crest", "#fbbf24", "#ef4444"),
  d("frost-crest", "Frostguard", "crest", "#a5f3fc", "#38bdf8"),
  d("witch-crest", "Witchwood", "crest", "#6ee7b7", "#14b8a6"),
  d("moon-crest", "Moonwarden", "crest", "#ddd6fe", "#a78bfa"),
  d("blood-crest", "Blood Knight", "crest", "#fda4af", "#dc2626"),
  d("sun-crest", "Sun Paladin", "crest", "#fef08a", "#f59e0b"),
  d("neon-ring", "Neon Ring", "spin", "#22d3ee", "#a855f7"),
  d("sunfire", "Sunfire", "spin", "#f97316", "#facc15"),
  d("toxic", "Toxic", "spin", "#84cc16", "#14b8a6"),
  d("rose-gold", "Rose Gold", "spin", "#fda4af", "#fbbf24"),
  d("ice-crown", "Ice Crown", "spin", "#e0f2fe", "#38bdf8"),
  d("vaporwave", "Vaporwave", "spin", "#f472b6", "#60a5fa", "#a78bfa"),
  d("rainbow", "Rainbow", "spin", "#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7"),
  d("blood-moon", "Blood Moon", "pulse", "#dc2626", "#7f1d1d"),
  d("heartbeat", "Heartbeat", "pulse", "#ec4899", "#f43f5e"),
  d("emerald-glow", "Emerald Glow", "pulse", "#10b981", "#065f46"),
  d("solar-flare", "Solar Flare", "pulse", "#fbbf24", "#ea580c"),
  d("void", "Void", "pulse", "#6d28d9", "#0f0a1e"),
  d("circuit", "Circuit", "dash", "#22d3ee", "#0e7490"),
  d("gold-chain", "Gold Chain", "dash", "#fbbf24", "#92400e"),
  d("candy", "Candy Cane", "dash", "#ef4444", "#ffffff"),
  d("matrix", "Matrix", "dash", "#22c55e", "#052e16"),
  d("electron", "Electron", "orbit", "#38bdf8", "#ffffff"),
  d("fireflies", "Fireflies", "orbit", "#facc15", "#fef08a"),
  d("sakura", "Sakura Orbit", "orbit", "#f9a8d4", "#fbcfe8"),
  d("comet", "Comet", "orbit", "#a78bfa", "#f5f3ff"),
];

const n = (id: string, name: string, kind: Nameplate["kind"], ...colors: string[]): Nameplate => ({ id, name, kind, colors });
export const NAMEPLATES: Nameplate[] = [
  n("dragon-forged", "Dragonforged", "etched", "#fbbf24", "#ef4444"),
  n("frost-etched", "Frozen Sigil", "etched", "#a5f3fc", "#38bdf8"),
  n("witch-etched", "Ancient Grove", "etched", "#6ee7b7", "#14b8a6"),
  n("moon-etched", "Lunar Relic", "etched", "#ddd6fe", "#a78bfa"),
  n("blood-etched", "Crimson Oath", "etched", "#fda4af", "#dc2626"),
  n("sun-etched", "Gilded Oath", "etched", "#fef08a", "#f59e0b"),
  n("aurora", "Aurora", "shimmer", "#22d3ee", "#a855f7", "#22c55e"),
  n("sunset", "Sunset", "shimmer", "#f97316", "#ec4899", "#8b5cf6"),
  n("ocean", "Ocean", "shimmer", "#0ea5e9", "#1e3a8a", "#06b6d4"),
  n("lava", "Lava", "shimmer", "#dc2626", "#f97316", "#facc15"),
  n("mint", "Mint", "shimmer", "#34d399", "#a7f3d0", "#14b8a6"),
  n("galaxy", "Galaxy", "shimmer", "#312e81", "#a855f7", "#ec4899"),
  n("gold", "Pure Gold", "shimmer", "#a16207", "#fde047", "#ca8a04"),
  n("chrome", "Chrome", "shimmer", "#71717a", "#f4f4f5", "#a1a1aa"),
  n("cotton", "Cotton Candy", "wave", "#f9a8d4", "#93c5fd"),
  n("forest", "Forest", "wave", "#166534", "#4ade80"),
  n("cyber", "Cyberpunk", "wave", "#facc15", "#ec4899"),
  n("deep-sea", "Deep Sea", "wave", "#0c4a6e", "#22d3ee"),
  n("berry", "Berry", "wave", "#9d174d", "#c084fc"),
  n("peach", "Peach", "wave", "#fb923c", "#fda4af"),
  n("neon-pink", "Neon Pink", "glow", "#ec4899"),
  n("neon-blue", "Neon Blue", "glow", "#3b82f6"),
  n("neon-green", "Neon Green", "glow", "#22c55e"),
  n("neon-red", "Neon Red", "glow", "#ef4444"),
  n("neon-purple", "Neon Purple", "glow", "#a855f7"),
  n("neon-gold", "Neon Gold", "glow", "#facc15"),
];

const e = (id: string, name: string, kind: Effect["kind"], glyph: string | undefined, ...colors: string[]): Effect => ({ id, name, kind, glyph, colors });
export const EFFECTS: Effect[] = [
  e("dragonfire", "Dragonfire", "dragon", undefined, "#fbbf24", "#ef4444", "#fb923c"),
  e("frostbound", "Frostbound", "runes", undefined, "#a5f3fc", "#38bdf8", "#e0f2fe"),
  e("witchwood", "Witchwood", "veil", undefined, "#6ee7b7", "#14b8a6", "#a3e635"),
  e("moonwarden", "Moonwarden", "runes", undefined, "#ddd6fe", "#a78bfa", "#93c5fd"),
  e("blood-oath", "Blood Oath", "dragon", undefined, "#fda4af", "#dc2626", "#f43f5e"),
  e("sun-paladin", "Sun Paladin", "veil", undefined, "#fef08a", "#f59e0b", "#fbbf24"),
  e("snowfall", "Snowfall", "fall", "❄", "#e0f2fe"),
  e("sakura-fall", "Sakura Petals", "fall", "✿", "#f9a8d4"),
  e("rain", "Midnight Rain", "fall", "│", "#60a5fa"),
  e("money", "Money Rain", "fall", "$", "#4ade80"),
  e("leaves", "Autumn Leaves", "fall", "❦", "#f97316"),
  e("confetti", "Confetti", "fall", "■", "#f472b6", "#facc15", "#38bdf8", "#4ade80"),
  e("hearts", "Floating Hearts", "rise", "♥", "#f43f5e", "#ec4899"),
  e("bubbles", "Bubbles", "rise", "○", "#7dd3fc"),
  e("flames", "Flames", "rise", "▲", "#f97316", "#facc15", "#dc2626"),
  e("embers", "Embers", "rise", "•", "#fb923c", "#fde047"),
  e("music", "Music Notes", "rise", "♪", "#c084fc", "#f0abfc"),
  e("ghosts", "Spooky", "rise", "☠", "#e5e7eb"),
  e("stars", "Starlight", "twinkle", "✦", "#fde047", "#ffffff"),
  e("sparkles", "Sparkles", "twinkle", "✧", "#f0abfc", "#a5f3fc"),
  e("galaxy-dust", "Galaxy Dust", "twinkle", "·", "#c4b5fd", "#ffffff"),
  e("lightning", "Lightning", "twinkle", "ϟ", "#facc15", "#38bdf8"),
  e("northern-lights", "Northern Lights", "aurora", undefined, "#22c55e", "#06b6d4", "#a855f7"),
  e("inferno", "Inferno Glow", "aurora", undefined, "#dc2626", "#f97316", "#facc15"),
  e("glitch", "Glitch", "scan", undefined, "#22d3ee", "#f43f5e"),
  e("hologram", "Hologram", "scan", undefined, "#a5f3fc", "#c084fc"),
];

export const BANNER_PRESETS = [
  "linear-gradient(135deg,#0f172a,#334155)", "linear-gradient(135deg,#7c3aed,#ec4899)", "linear-gradient(135deg,#0ea5e9,#22c55e)",
  "linear-gradient(135deg,#f97316,#dc2626)", "linear-gradient(135deg,#111827,#6d28d9)", "linear-gradient(135deg,#facc15,#f97316)",
  "linear-gradient(135deg,#14b8a6,#1e3a8a)", "linear-gradient(135deg,#f9a8d4,#93c5fd)", "#3b82f6", "#ef4444", "#22c55e", "#18181b",
];

export const findDecoration = (id?: string | null) => DECORATIONS.find((x) => x.id === id);
export const findNameplate = (id?: string | null) => NAMEPLATES.find((x) => x.id === id);
export const findEffect = (id?: string | null) => EFFECTS.find((x) => x.id === id);

export const PROFILE_BUNDLES = [
  { name: "Dragonfire", effect: "dragonfire", decoration: "dragon-crest", nameplate: "dragon-forged" },
  { name: "Frostbound", effect: "frostbound", decoration: "frost-crest", nameplate: "frost-etched" },
  { name: "Witchwood", effect: "witchwood", decoration: "witch-crest", nameplate: "witch-etched" },
  { name: "Moonwarden", effect: "moonwarden", decoration: "moon-crest", nameplate: "moon-etched" },
  { name: "Blood Oath", effect: "blood-oath", decoration: "blood-crest", nameplate: "blood-etched" },
  { name: "Sun Paladin", effect: "sun-paladin", decoration: "sun-crest", nameplate: "sun-etched" },
];
