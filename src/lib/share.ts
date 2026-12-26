import type { RankList } from '../types';
import { ITEM_NAME_MAX, LABEL_MAX, MAX_ITEMS, MAX_TIERS, TITLE_MAX, makeList, makeTier, normalizeList } from './data';
import { TIER_COLORS } from './data';
import { isValidHex } from './util';

/**
 * Share links carry text only: a title, tier labels and item names.
 * Photos stay on the device that made the list.
 *
 * Wire format (short keys keep the URL small):
 *   { v: 1, t: title, r: [ [label, color, [names...]], ... ], u: [unranked names...] }
 */
export type ShareTier = [label: string, color: string, names: string[]];
export type SharePayload = { v: 1; t: string; r: ShareTier[]; u: string[] };

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(code: string): Uint8Array {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function buildPayload(list: RankList): SharePayload {
  return {
    v: 1,
    t: list.title.slice(0, TITLE_MAX),
    r: list.tiers.slice(0, MAX_TIERS).map((tier) => [
      tier.label.slice(0, LABEL_MAX),
      tier.color,
      tier.items.map((i) => i.name.slice(0, ITEM_NAME_MAX)),
    ]),
    u: list.tray.slice(0, MAX_ITEMS).map((i) => i.name.slice(0, ITEM_NAME_MAX)),
  };
}

export function encodeShare(list: RankList): string {
  const json = JSON.stringify(buildPayload(list));
  return toBase64Url(new TextEncoder().encode(json));
}

function cleanString(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** Decode and sanitize a share code. Returns null when the code is invalid. */
export function decodeShare(code: string): SharePayload | null {
  if (!code || code.length > 60_000) return null;
  let parsed: unknown;
  try {
    const json = new TextDecoder().decode(fromBase64Url(code));
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const raw = parsed as Record<string, unknown>;
  if (raw.v !== 1) return null;
  const rawTiers = Array.isArray(raw.r) ? raw.r.slice(0, MAX_TIERS) : [];
  if (!rawTiers.length) return null;
  let budget = MAX_ITEMS;
  const tiers: ShareTier[] = [];
  for (const entry of rawTiers) {
    if (!Array.isArray(entry)) return null;
    const label = cleanString(entry[0], LABEL_MAX) || '—';
    const color = isValidHex(entry[1]) ? entry[1] : TIER_COLORS[tiers.length % TIER_COLORS.length];
    const names: string[] = [];
    const rawNames = Array.isArray(entry[2]) ? entry[2] : [];
    for (const n of rawNames) {
      if (budget <= 0) break;
      const name = cleanString(n, ITEM_NAME_MAX);
      if (!name) continue;
      names.push(name);
      budget -= 1;
    }
    tiers.push([label, color, names]);
  }
  const unranked: string[] = [];
  const rawUnranked = Array.isArray(raw.u) ? raw.u : [];
  for (const n of rawUnranked) {
    if (budget <= 0) break;
    const name = cleanString(n, ITEM_NAME_MAX);
    if (!name) continue;
    unranked.push(name);
    budget -= 1;
  }
  return { v: 1, t: cleanString(raw.t, TITLE_MAX) || 'Shared ranking', r: tiers, u: unranked };
}

export function shareUrlFor(list: RankList, origin = window.location.origin, pathname = window.location.pathname): string {
  const base = `${origin}${pathname}`.replace(/\/index\.html$/, '/');
  return `${base}#/s/${encodeShare(list)}`;
}

/** Build a fresh local list from a shared payload. Photos are not part of the link. */
export function payloadToList(payload: SharePayload): RankList {
  const base = makeList(payload.t);
  const tiers = payload.r.map(([label, color, names], i) => {
    const tier = makeTier(label, color);
    tier.id = `${base.id}-t${i}`;
    tier.items = names.map((name, j) => ({ id: `${base.id}-t${i}-i${j}`, name }));
    return tier;
  });
  const tray = payload.u.map((name, j) => ({ id: `${base.id}-u${j}`, name }));
  return { ...base, tiers: tiers.length ? tiers : base.tiers, tray };
}

/** Round-trip through the normalizer so imported lists pass the same checks as stored ones. */
export function sanitizeList(list: RankList): RankList {
  return normalizeList(list) ?? list;
}
