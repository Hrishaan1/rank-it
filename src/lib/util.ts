/** Small shared helpers. No dependencies. */

export function uid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** FNV-1a hash of a string, as an unsigned 32-bit integer. */
export function hashStr(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic sticker tilt in degrees, between -3.4 and 3.4. */
export function tiltFor(id: string): number {
  const n = hashStr(id);
  return Math.round((((n % 681) / 680) * 6.8 - 3.4) * 10) / 10;
}

/** Deterministic tint index for text-only stickers. */
export function tintFor(id: string, count: number): number {
  return Math.floor(hashStr(`t${id}`) / 7) % Math.max(1, count);
}

function channel(hex: string, start: number): number {
  const v = parseInt(hex.slice(start, start + 2), 16);
  return Number.isFinite(v) ? v : 0;
}

function relLum(hex: string): number {
  const toLin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLin(channel(hex, 1)) + 0.7152 * toLin(channel(hex, 3)) + 0.0722 * toLin(channel(hex, 5));
}

export const INK = '#211a15';
export const PAPER_LIGHT = '#fffaf0';

/** Pick ink or light paper text for a background color, whichever reads better. */
export function inkOn(hex: string): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return INK;
  const lum = relLum(hex);
  const inkLum = relLum(INK);
  const paperLum = relLum(PAPER_LIGHT);
  const cInk = (Math.max(lum, inkLum) + 0.05) / (Math.min(lum, inkLum) + 0.05);
  const cPaper = (Math.max(lum, paperLum) + 0.05) / (Math.min(lum, paperLum) + 0.05);
  return cPaper >= cInk ? PAPER_LIGHT : INK;
}

export function isValidHex(hex: unknown): hex is string {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex);
}

export function timeAgo(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 45) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr${h === 1 ? '' : 's'} ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo} mo ago`;
  return `${Math.floor(mo / 12)} yr ago`;
}

/** Seeded PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Build an irregular torn-paper polygon for clip-path.
 * Coordinates are percentages so it scales with the sheet.
 */
export function tornPolygon(seed = 7, stepsX = 16, stepsY = 12): string {
  const rnd = mulberry32(seed * 7919 + 13);
  const ampX = 0.7;
  const ampY = 0.4;
  const pts: string[] = [];
  const f = (v: number) => `${v.toFixed(2)}%`;
  for (let i = 0; i <= stepsX; i += 1) {
    const jitter = i === 0 || i === stepsX ? 0 : rnd() * ampY;
    pts.push(`${f((i / stepsX) * 100)} ${f(jitter)}`);
  }
  for (let i = 1; i < stepsY; i += 1) {
    pts.push(`${f(100 - rnd() * ampX)} ${f((i / stepsY) * 100)}`);
  }
  for (let i = stepsX; i >= 0; i -= 1) {
    const jitter = i === 0 || i === stepsX ? 0 : rnd() * ampY;
    pts.push(`${f((i / stepsX) * 100)} ${f(100 - jitter)}`);
  }
  for (let i = stepsY - 1; i >= 1; i -= 1) {
    pts.push(`${f(rnd() * ampX)} ${f((i / stepsY) * 100)}`);
  }
  return `polygon(${pts.join(', ')})`;
}

export function loadImageEl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image could not be loaded'));
    img.src = src;
  });
}

export function safeFileName(title: string): string {
  const base = title
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase()
    .slice(0, 40);
  return base || 'tier-list';
}
