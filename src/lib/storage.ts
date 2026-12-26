import type { ImageMap, RankList } from '../types';
import { normalizeList } from './data';

const KEY_LISTS = 'rankit.lists.v1';
const KEY_IMAGES = 'rankit.images.v1';
const KEY_META = 'rankit.meta.v1';

export type Meta = {
  installHintDismissed?: boolean;
};

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function loadLists(): RankList[] {
  const raw = read(KEY_LISTS);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: RankList[] = [];
    for (const entry of parsed) {
      const list = normalizeList(entry);
      if (!list) continue;
      if (seen.has(list.id)) list.id = `${list.id}-${out.length}`;
      seen.add(list.id);
      out.push(list);
    }
    return out;
  } catch {
    return [];
  }
}

export function saveLists(lists: RankList[]): boolean {
  return write(KEY_LISTS, JSON.stringify(lists));
}

export function loadImages(): ImageMap {
  const raw = read(KEY_IMAGES);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: ImageMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && value.startsWith('data:image/')) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveImages(images: ImageMap): boolean {
  return write(KEY_IMAGES, JSON.stringify(images));
}

export function loadMeta(): Meta {
  const raw = read(KEY_META);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Meta;
  } catch {
    return {};
  }
}

export function saveMeta(meta: Meta): void {
  write(KEY_META, JSON.stringify(meta));
}
