import type { Item, RankList, Tier } from '../types';
import { isValidHex, tiltFor, uid } from './util';

export const TIER_COLORS = [
  '#e5512f', // tomato
  '#f2a52c', // mustard
  '#209c8b', // teal
  '#3d6cb0', // blueprint blue
  '#8a63b8', // plum
  '#e0638e', // bubblegum
  '#c9863a', // kraft orange
  '#4f8c57', // leaf
  '#58616e', // slate
];

export const DEFAULT_LABELS = ['S', 'A', 'B', 'C', 'D'];

export const STICKER_TINTS = ['#fde7a2', '#f8c6bd', '#bfe5d6', '#c6dcf6', '#e3cdf3', '#fbd2a2'];

export const TITLE_MAX = 60;
export const LABEL_MAX = 8;
export const ITEM_NAME_MAX = 60;
export const MAX_TIERS = 24;
export const MAX_ITEMS = 500;

export function makeItem(name: string, imageId?: string): Item {
  return imageId ? { id: uid(), name, imageId } : { id: uid(), name };
}

export function makeTier(label: string, color: string): Tier {
  return { id: uid(), label, color, items: [] };
}

function nextLabel(tiers: Tier[]): string {
  const used = new Set(tiers.map((t) => t.label.trim().toUpperCase()));
  for (const ch of 'SABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (!used.has(ch)) return ch;
  }
  let n = tiers.length + 1;
  while (used.has(`T${n}`)) n += 1;
  return `T${n}`;
}

export function nextTierLabel(tiers: Tier[]): string {
  return nextLabel(tiers);
}

export function nextTierColor(tiers: Tier[]): string {
  const used = new Set(tiers.map((t) => t.color.toLowerCase()));
  const free = TIER_COLORS.find((c) => !used.has(c));
  return free ?? TIER_COLORS[tiers.length % TIER_COLORS.length];
}

export function nextColorInPalette(current: string, avoid: string[] = []): string {
  const idx = TIER_COLORS.findIndex((c) => c.toLowerCase() === current.toLowerCase());
  const blocked = new Set(avoid.map((c) => c.toLowerCase()));
  for (let step = 1; step <= TIER_COLORS.length; step += 1) {
    const candidate = TIER_COLORS[(idx + step + TIER_COLORS.length) % TIER_COLORS.length];
    if (!blocked.has(candidate.toLowerCase())) return candidate;
  }
  return TIER_COLORS[(idx + 1 + TIER_COLORS.length) % TIER_COLORS.length];
}

export function makeList(title = 'Untitled ranking'): RankList {
  const now = Date.now();
  return {
    id: uid(),
    title,
    tiers: DEFAULT_LABELS.map((label, i) => makeTier(label, TIER_COLORS[i % TIER_COLORS.length])),
    tray: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** A small text-only demo list, so drag-and-drop can be tried in one tap. */
export function makeSampleList(): RankList {
  const now = Date.now();
  const items = (names: string[]) => names.map((n) => makeItem(n));
  return {
    id: uid(),
    title: 'Snack Draft',
    tiers: [
      { ...makeTier('S', '#e5512f'), items: items(['Boba', 'Fresh pizza']) },
      { ...makeTier('A', '#f2a52c'), items: items(['Instant ramen']) },
      { ...makeTier('B', '#209c8b'), items: items(['Popcorn', 'Birthday cake']) },
      { ...makeTier('C', '#3d6cb0'), items: [] },
      { ...makeTier('D', '#8a63b8'), items: items(['Candy corn']) },
    ],
    tray: items(['Cold fries', 'Trail mix', 'Mystery snack']),
    createdAt: now,
    updatedAt: now,
  };
}

export function cloneList(list: RankList, newTitle?: string): RankList {
  const now = Date.now();
  return {
    id: uid(),
    title: (newTitle ?? `${list.title} copy`).slice(0, TITLE_MAX),
    tiers: list.tiers.map((tier) => ({
      id: uid(),
      label: tier.label,
      color: tier.color,
      items: tier.items.map((item) => ({ ...item, id: uid() })),
    })),
    tray: list.tray.map((item) => ({ ...item, id: uid() })),
    createdAt: now,
    updatedAt: now,
  };
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function normalizeItem(raw: unknown, index: number): Item | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = cleanText(r.name, ITEM_NAME_MAX);
  if (!name) return null;
  const id = cleanText(r.id, 64) || `item-${index}-${uid()}`;
  const imageId = cleanText(r.imageId, 64);
  return imageId ? { id, name, imageId } : { id, name };
}

function normalizeTier(raw: unknown, index: number): Tier | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const label = cleanText(r.label, LABEL_MAX) || '—';
  const color = isValidHex(r.color) ? r.color : TIER_COLORS[index % TIER_COLORS.length];
  const seen = new Set<string>();
  const rawItems = Array.isArray(r.items) ? r.items : [];
  const items: Item[] = [];
  rawItems.forEach((it, i) => {
    const item = normalizeItem(it, i);
    if (!item) return;
    if (seen.has(item.id)) item.id = `${item.id}-${i}`;
    seen.add(item.id);
    items.push(item);
  });
  return {
    id: cleanText(r.id, 64) || `tier-${index}-${uid()}`,
    label,
    color,
    items,
  };
}

/** Defensive normalizer for data from localStorage or a share link. Returns null when unusable. */
export function normalizeList(raw: unknown): RankList | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const rawTiers = Array.isArray(r.tiers) ? r.tiers.slice(0, MAX_TIERS) : [];
  const tiers: Tier[] = [];
  rawTiers.forEach((t, i) => {
    const tier = normalizeTier(t, i);
    if (tier) tiers.push(tier);
  });
  const seen = new Set<string>();
  for (const tier of tiers) for (const item of tier.items) seen.add(item.id);
  const rawTray = Array.isArray(r.tray) ? r.tray.slice(0, MAX_ITEMS) : [];
  const tray: Item[] = [];
  rawTray.forEach((t, i) => {
    const item = normalizeItem(t, i);
    if (!item) return;
    if (seen.has(item.id)) item.id = `${item.id}-t${i}`;
    seen.add(item.id);
    tray.push(item);
  });
  const now = Date.now();
  const createdAt = typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : now;
  const updatedAt = typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : createdAt;
  return {
    id: cleanText(r.id, 64) || uid(),
    title: cleanText(r.title, TITLE_MAX) || 'Untitled ranking',
    tiers,
    tray,
    createdAt,
    updatedAt,
  };
}

/** Stable per-item sticker tilt is derived from the id; exported for components. */
export { tiltFor };
