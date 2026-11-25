import { describe, expect, it } from "vitest";
import { checkNumbers, findOverlaps, groundDraft, longestSharedRun, matchEntity, normalizeNumber, numbersIn, sourceStanding, type Draft, type Excerpt } from "./grounding";

const excerpt = (id: string, text: string, url = `https://example.org/${id}`): Excerpt => ({ id, url, license: "CC BY-SA 4.0", text });

const fares = excerpt("s1", "A single ticket costs €2.60 and is valid for 90 minutes. The airport bus is 17,50 € each way. A 24-hour pass costs 1.200 Ft.", "https://transit.example/fares");
const guide = excerpt(
  "s2",
  "The old town is compact and walkable. The cathedral square fills with students in the evening, and the riverside path runs for several kilometres past the university district towards the castle.",
);

describe("numbers", () => {
  it("normalizes thousands and decimal separators", () => {
    expect(normalizeNumber("1,200")).toBe("1200");
    expect(normalizeNumber("1.200")).toBe("1200");
    expect(normalizeNumber("17,50")).toBe("17.5");
    expect(normalizeNumber("2.60")).toBe("2.6");
    expect(numbersIn(fares.text)).toEqual(["2.6", "90", "17.5", "24", "1200"]);
  });

  it("keeps a number that a cited source states", () => {
    expect(checkNumbers(2.6, [fares])).toEqual({ grounded: true, missing: [] });
    expect(checkNumbers("EUR 17.50 each way, 90 minutes", [fares]).grounded).toBe(true);
  });

  it("flags a fabricated number", () => {
    expect(checkNumbers(3.1, [fares])).toEqual({ grounded: false, missing: ["3.1"] });
    expect(checkNumbers("about EUR 45 by taxi", [fares, guide]).missing).toEqual(["45"]);
  });

  it("accepts numbers the pipeline computed itself", () => {
    expect(checkNumbers("12 rainy days, highs of 31", [], { computed: [12, 31] }).grounded).toBe(true);
    expect(checkNumbers("12 rainy days, highs of 31", []).grounded).toBe(false);
  });

  it("lets small counts through in prose only when asked", () => {
    expect(checkNumbers("3 tram lines cross the center", [guide], { allowSmall: true }).grounded).toBe(true);
    expect(checkNumbers(3, [guide]).grounded).toBe(false);
  });
});

describe("overlap", () => {
  it("measures the longest run of shared words", () => {
    expect(longestSharedRun("the riverside path runs for several kilometres", guide.text)).toBe(7);
    expect(longestSharedRun("zebra quantum xylophone", guide.text)).toBe(0);
  });

  it("rejects a sentence copied from a source", () => {
    const copied = "Good to know: the riverside path runs for several kilometres past the university district towards the castle.";
    const found = findOverlaps(copied, [fares, guide]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ sourceId: "s2", words: 14 });
  });

  it("accepts original wording that shares only short phrases", () => {
    expect(findOverlaps("Students gather in the cathedral square after dark. Walk the riverside path out to the castle.", [guide])).toEqual([]);
  });
});

describe("entities", () => {
  const known = ["Louvre Museum", "Cathédrale Notre-Dame de Paris", "Jardin du Luxembourg", "Sainte-Chapelle", "Le Caveau de la Huchette"];

  it("matches a name to a known place despite articles and accents", () => {
    expect(matchEntity("The Louvre", known)).toBe("Louvre Museum");
    expect(matchEntity("Notre-Dame Cathedral", known)).toBe("Cathédrale Notre-Dame de Paris");
    expect(matchEntity("Sainte Chapelle", known)).toBe("Sainte-Chapelle");
    expect(matchEntity("Caveau de la Huchette", known)).toBe("Le Caveau de la Huchette");
  });

  it("does not match a place that is not in the bundle", () => {
    expect(matchEntity("Museum of Imaginary Art", known)).toBeNull();
    expect(matchEntity("Club Fantasma", known)).toBeNull();
  });
});

describe("source standing", () => {
  it("tells official and reputable sites from the rest", () => {
    expect(sourceStanding("https://travel.state.gov/content/travel.html")).toBe("official");
    expect(sourceStanding("https://www.service-public.gouv.fr/x")).toBe("official");
    expect(sourceStanding("https://home-affairs.ec.europa.eu/x")).toBe("official");
    expect(sourceStanding("https://www.bbc.co.uk/news/1")).toBe("reputable");
    expect(sourceStanding("https://weed-travel-blog.example/x")).toBe("other");
  });
});

describe("groundDraft", () => {
  const draft = (): Draft => ({
    tagline: "A compact river city with a student-filled old town.",
    airport_to_center: [
      { route: "Airport bus", price: 17.5, verification: "auto", source: fares.url },
      { route: "Taxi", price: 45, verification: "auto", source: fares.url },
    ],
    getting_around: {
      transit_summary: "Trams and buses. The riverside path runs for several kilometres past the university district towards the castle.",
      tickets: [
        { name: "Single", price: 2.6, verification: "auto", source: fares.url },
        { name: "Day pass", price: 7, verification: "auto" },
      ],
    },
    top_attractions: [{ name: "The Cathedral Square" }, { name: "Dragon Aquarium" }],
    nightlife: { venues: [{ name: "Riverside Path" }, { name: "Club Fantasma" }] },
    cannabis: { summary: "Illegal; fines apply.", source: "https://weed-travel-blog.example/x" },
    entry_us_citizens: { summary: "No visa for stays under 90 days.", source: "https://travel.state.gov/country.html" },
  });

  it("drops fabricated prices and keeps sourced ones", () => {
    const d = draft();
    const report = groundDraft(d, [fares, guide], ["Cathedral Square", "Riverside Path"]);
    expect(d.airport_to_center![0]).toMatchObject({ price: 17.5, verification: "auto" });
    expect(d.airport_to_center![1]).toMatchObject({ price: null, verification: "estimate" });
    expect(d.getting_around!.tickets![0].price).toBe(2.6);
    // No source cited at all: nothing backs the number.
    expect(d.getting_around!.tickets![1].price).toBeNull();
    expect(report.droppedPrices).toHaveLength(2);
  });

  it("drops sights and venues that match no known place", () => {
    const d = draft();
    const report = groundDraft(d, [fares, guide], ["Cathedral Square", "Riverside Path"]);
    expect(d.top_attractions!.map((a) => a.name)).toEqual(["The Cathedral Square"]);
    expect(d.nightlife!.venues!.map((v) => v.name)).toEqual(["Riverside Path"]);
    expect(report.droppedNames).toEqual(["top_attractions: Dragon Aquarium", "nightlife.venues: Club Fantasma"]);
  });

  it("asks for a rewrite of copied text and sends unsourced law to review", () => {
    const report = groundDraft(draft(), [fares, guide], []);
    expect(report.rewrite.map((r) => r.path)).toEqual(["getting_around.transit_summary"]);
    expect(report.needsReview).toEqual(["cannabis"]);
  });
});
