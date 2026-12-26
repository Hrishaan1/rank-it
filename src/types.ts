export type Item = {
  id: string;
  name: string;
  /** Key into the local image store. Missing or unknown keys fall back to a text sticker. */
  imageId?: string;
};

export type Tier = {
  id: string;
  label: string;
  color: string;
  items: Item[];
};

export type RankList = {
  id: string;
  title: string;
  tiers: Tier[];
  /** Items that are not placed in a tier yet. The tray is a valid drop target. */
  tray: Item[];
  createdAt: number;
  updatedAt: number;
};

export type ImageMap = Record<string, string>;

/** Pseudo tier id for the "to be placed" tray. */
export const TRAY_ID = 'tray';

export type DropTarget = { tierId: string; index: number };

export function findItem(list: RankList, itemId: string): Item | null {
  for (const tier of list.tiers) {
    const hit = tier.items.find((item) => item.id === itemId);
    if (hit) return hit;
  }
  return list.tray.find((item) => item.id === itemId) ?? null;
}

export function allItems(list: RankList): { item: Item; tierId: string }[] {
  const out: { item: Item; tierId: string }[] = [];
  for (const tier of list.tiers) for (const item of tier.items) out.push({ item, tierId: tier.id });
  for (const item of list.tray) out.push({ item, tierId: TRAY_ID });
  return out;
}

export function collectImageIds(lists: RankList[]): Set<string> {
  const ids = new Set<string>();
  for (const list of lists) {
    for (const { item } of allItems(list)) if (item.imageId) ids.add(item.imageId);
  }
  return ids;
}
