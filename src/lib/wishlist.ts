/**
 * The ranked wishlist. Cities sit in three tiers (Must, Want, Maybe) and are
 * ordered within each. The final rank runs through Must in order, then Want,
 * then Maybe, with no cap on how many cities there are.
 */
import { WISH_TIERS, tierOf, type WishTier, type WishlistItem } from "./model";

const tierIndex = (w: WishlistItem) => WISH_TIERS.indexOf(tierOf(w));

/** Sorts by tier then rank, and renumbers 1 to n. Every edit below ends here. */
export function orderWishlist(list: WishlistItem[]): WishlistItem[] {
  return [...list]
    .map((w, i) => ({ w, i }))
    .sort((a, b) => tierIndex(a.w) - tierIndex(b.w) || a.w.rank - b.w.rank || a.i - b.i)
    .map(({ w }, i) => ({ ...w, tier: tierOf(w), rank: i + 1 }));
}

/** The cities of one tier, best first. */
export function inTier(list: WishlistItem[], tier: WishTier): WishlistItem[] {
  return orderWishlist(list).filter((w) => w.tier === tier);
}

/** Adds a city at the bottom of a tier. Adding one already listed changes nothing. */
export function addWish(list: WishlistItem[], cityId: string, tier: WishTier = "want"): WishlistItem[] {
  if (list.some((w) => w.cityId === cityId)) return list;
  return orderWishlist([...list, { cityId, tier, rank: Number.MAX_SAFE_INTEGER }]);
}

export function removeWish(list: WishlistItem[], cityId: string): WishlistItem[] {
  return orderWishlist(list.filter((w) => w.cityId !== cityId));
}

/** Moves a city to the bottom of another tier. */
export function setTier(list: WishlistItem[], cityId: string, tier: WishTier): WishlistItem[] {
  const item = list.find((w) => w.cityId === cityId);
  if (!item || tierOf(item) === tier) return list;
  return orderWishlist(list.map((w) => (w.cityId === cityId ? { ...w, tier, rank: Number.MAX_SAFE_INTEGER } : w)));
}

/** Moves a city one place up (-1) or down (1) within its tier. */
export function moveWithinTier(list: WishlistItem[], cityId: string, direction: -1 | 1): WishlistItem[] {
  const ordered = orderWishlist(list);
  const i = ordered.findIndex((w) => w.cityId === cityId);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= ordered.length || ordered[i].tier !== ordered[j].tier) return list;
  [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
  return ordered.map((w, k) => ({ ...w, rank: k + 1 }));
}

/** Sets a tier's order after a drag. Ids not in the tier are ignored. */
export function reorderTier(list: WishlistItem[], tier: WishTier, cityIds: string[]): WishlistItem[] {
  const position = new Map(cityIds.map((id, i) => [id, i]));
  return orderWishlist(
    list.map((w) => (tierOf(w) === tier && position.has(w.cityId) ? { ...w, rank: position.get(w.cityId)! - cityIds.length } : w)),
  );
}

/**
 * Puts a city at `index` (0 = top) in a tier, from wherever it was: the drop
 * at the end of a drag, within a tier or across. The index counts the tier's
 * other cities, so it reads the same as the gap shown while dragging.
 */
export function placeWish(list: WishlistItem[], cityId: string, tier: WishTier, index: number): WishlistItem[] {
  const ordered = orderWishlist(list);
  const item = ordered.find((w) => w.cityId === cityId);
  if (!item) return list;
  const rest = ordered.filter((w) => w.cityId !== cityId);
  const out: WishlistItem[] = [];
  for (const t of WISH_TIERS) {
    const group = rest.filter((w) => w.tier === t);
    if (t === tier) group.splice(Math.max(0, Math.min(index, group.length)), 0, { ...item, tier });
    out.push(...group);
  }
  return out.map((w, i) => ({ ...w, rank: i + 1 }));
}
