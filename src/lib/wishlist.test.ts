import { describe, expect, it } from "vitest";
import type { WishlistItem } from "./model";
import { rankValue } from "./optimizer/score";
import { currentBench, type PlanState } from "./plan";
import { addWish, inTier, moveWithinTier, orderWishlist, placeWish, removeWish, reorderTier, setTier } from "./wishlist";

const ids = (list: WishlistItem[]) => list.map((w) => `${w.rank}:${w.cityId}:${w.tier}`);

describe("wishlist tiers", () => {
  const list = [
    ...addWish(addWish(addWish([], "rome", "want"), "paris", "must"), "oslo", "maybe"),
  ];

  it("ranks Must first, then Want, then Maybe", () => {
    expect(ids(list)).toEqual(["1:paris:must", "2:rome:want", "3:oslo:maybe"]);
  });

  it("adds to the bottom of the tier and ignores a repeat", () => {
    const more = addWish(list, "lisbon", "must");
    expect(ids(more)).toEqual(["1:paris:must", "2:lisbon:must", "3:rome:want", "4:oslo:maybe"]);
    expect(addWish(more, "lisbon", "maybe")).toBe(more);
  });

  it("has no cap on how many cities are listed", () => {
    let big: WishlistItem[] = [];
    for (let i = 0; i < 200; i++) big = addWish(big, `city-${i}`, i % 3 === 0 ? "must" : "want");
    expect(big).toHaveLength(200);
    expect(big.map((w) => w.rank)).toEqual(Array.from({ length: 200 }, (_, i) => i + 1));
  });

  it("moves a city to the bottom of another tier", () => {
    const moved = setTier(addWish(list, "lisbon", "must"), "paris", "want");
    expect(ids(moved)).toEqual(["1:lisbon:must", "2:rome:want", "3:paris:want", "4:oslo:maybe"]);
  });

  it("moves within a tier but never across one", () => {
    const more = addWish(list, "lisbon", "must");
    expect(ids(moveWithinTier(more, "lisbon", -1)).slice(0, 2)).toEqual(["1:lisbon:must", "2:paris:must"]);
    expect(moveWithinTier(more, "lisbon", 1)).toBe(more);
    expect(moveWithinTier(more, "rome", -1)).toBe(more);
  });

  it("takes a dragged order for one tier", () => {
    let more = addWish(addWish(list, "lisbon", "want"), "porto", "want");
    more = reorderTier(more, "want", ["porto", "rome", "lisbon"]);
    expect(inTier(more, "want").map((w) => w.cityId)).toEqual(["porto", "rome", "lisbon"]);
    expect(more[0].cityId).toBe("paris");
  });

  it("drops a city at any spot in any tier", () => {
    const more = addWish(addWish(list, "lisbon", "want"), "porto", "must");
    // Want to the top of Must.
    expect(ids(placeWish(more, "lisbon", "must", 0))).toEqual(["1:lisbon:must", "2:paris:must", "3:porto:must", "4:rome:want", "5:oslo:maybe"]);
    // Must to the middle of Want, then Maybe into an empty spot at the end of Want.
    expect(ids(placeWish(more, "paris", "want", 1))).toEqual(["1:porto:must", "2:rome:want", "3:paris:want", "4:lisbon:want", "5:oslo:maybe"]);
    expect(ids(placeWish(more, "oslo", "want", 99))).toEqual(["1:paris:must", "2:porto:must", "3:rome:want", "4:lisbon:want", "5:oslo:want"]);
    // Within a tier: down one.
    expect(ids(placeWish(more, "paris", "must", 1)).slice(0, 2)).toEqual(["1:porto:must", "2:paris:must"]);
    expect(placeWish(more, "nowhere", "must", 0)).toBe(more);
  });

  it("renumbers after a removal", () => {
    expect(ids(removeWish(list, "rome"))).toEqual(["1:paris:must", "2:oslo:maybe"]);
  });

  it("treats saves from before tiers as Must", () => {
    expect(ids(orderWishlist([{ cityId: "b", rank: 2 }, { cityId: "a", rank: 1 }]))).toEqual(["1:a:must", "2:b:must"]);
  });
});

describe("rankValue", () => {
  it("follows 1 / (1 + 0.15 (rank - 1))", () => {
    expect(rankValue(1)).toBe(1);
    expect(rankValue(2)).toBeCloseTo(1 / 1.15, 10);
    expect(rankValue(21)).toBeCloseTo(0.25, 10);
  });

  it("scales by tier: Must 1, Want 0.6, Maybe 0.3", () => {
    expect(rankValue(1, "want")).toBeCloseTo(0.6, 10);
    expect(rankValue(1, "maybe")).toBeCloseTo(0.3, 10);
    expect(rankValue(5, "want")).toBeCloseTo(0.6 / 1.6, 10);
  });

  it("never reaches zero, however long the list", () => {
    expect(rankValue(150, "maybe")).toBeGreaterThan(0);
    expect(rankValue(150)).toBeLessThan(rankValue(149));
  });
});

describe("currentBench", () => {
  const state = (over: Partial<PlanState> = {}): PlanState => ({
    semester: { cityId: "london", university: "UCL", housingAddress: "", start: "2027-01-11", end: "2027-04-23", homeAirports: [] },
    windows: [
      { id: "w1", start: "2027-02-05", end: "2027-02-07", type: "weekend", source: "user" },
      { id: "w2", start: "2027-03-05", end: "2027-03-07", type: "weekend", source: "user" },
    ],
    wishlist: addWish(addWish(addWish([], "paris", "must"), "tokyo", "must"), "bruges", "want"),
    trips: [{ id: "w1:paris", windowId: "w1", cityId: "paris", status: "idea" }],
    skipped: [],
    weights: { price: 60, weather: 40 },
    budget: { total: 0, currency: "USD", fixed: [] },
    expenses: [],
    clock: "2027-01-15",
    ...over,
  });

  it("lists wishlist cities with no trip, with the reason for each", () => {
    expect(currentBench(state())).toEqual([
      // Tokyo is long-haul from London: 2 days there and 2 of travel.
      { cityId: "tokyo", reason: "too-short", needs: 4 },
      { cityId: "bruges", reason: "can-fit" },
    ]);
  });

  it("says so when every window is taken", () => {
    const trips = [...state().trips, { id: "w2:bruges", windowId: "w2", cityId: "bruges", status: "idea" as const }];
    expect(currentBench(state({ trips }))).toEqual([{ cityId: "tokyo", reason: "no-windows" }]);
  });
});
