import { describe, expect, it } from "vitest";
import { KbIndex } from "@kb/schema";
import index from "./index.generated.json";
import { findDuplicate, fold, searchCities, wordSimilarity } from "./search";

const cities = KbIndex.parse(index);
const top = (q: string, near?: { lat: number; lng: number }) => searchCities(q, cities, { near })[0]?.city.id;

describe("KB index", () => {
  it("holds the 150 seed cities, each valid and unique", () => {
    expect(cities).toHaveLength(150);
    expect(new Set(cities.map((c) => c.id)).size).toBe(150);
    expect(new Set(cities.map((c) => c.fare_code)).size).toBe(150);
  });
});

describe("searchCities", () => {
  it("folds case and accents", () => {
    expect(fold("São Paulo")).toBe("sao paulo");
    expect(fold("  Kraków ")).toBe("krakow");
    expect(top("malaga")).toBe("malaga");
    expect(top("REYKJAVIK")).toBe("reykjavik");
  });

  it("finds a city by a local name or alias", () => {
    expect(top("Praha")).toBe("prague");
    expect(top("Firenze")).toBe("florence");
    expect(top("Saigon")).toBe("ho-chi-minh-city");
    expect(top("Amalfi")).toBe("sorrento");
    expect(top("Machu Picchu")).toBe("cusco");
  });

  it("matches as you type, names before aliases", () => {
    expect(top("lis")).toBe("lisbon");
    expect(top("san")).toMatch(/^san/);
    expect(searchCities("ba", cities).map((h) => h.city.id)).toEqual(expect.arrayContaining(["barcelona", "bath", "bali", "bangkok"]));
  });

  it("matches a later word in a name", () => {
    expect(top("Kong")).toBe("hong-kong");
    expect(top("Algarve")).toBe("lagos");
  });

  it("forgives a typo", () => {
    expect(top("Barcelonna")).toBe("barcelona");
    expect(top("Edinburg")).toBe("edinburgh");
    expect(top("Copenhagn")).toBe("copenhagen");
  });

  it("returns nothing for a place the KB does not have", () => {
    expect(searchCities("Leuven", cities)).toEqual([]);
    expect(searchCities("Hoi An", cities)).toEqual([]);
    expect(searchCities("   ", cities)).toEqual([]);
  });

  it("breaks a tie by distance", () => {
    const fromSantiago = { lat: -33.45, lng: -70.67 };
    const hits = searchCities("san", cities, { near: fromSantiago }).filter((h) => h.score === 2);
    expect(hits[0].city.id).toBe("santiago");
  });

  it("scores trigram similarity like pg_trgm's word_similarity", () => {
    expect(wordSimilarity("lisbon", "lisbon lisboa")).toBe(1);
    expect(wordSimilarity("xyz", "lisbon")).toBe(0);
  });
});

describe("findDuplicate", () => {
  const known = cities.map((c) => ({ ...c, wikidata_qid: c.id === "ghent" ? "Q1296" : null }));

  it("matches on Wikidata id first", () => {
    expect(findDuplicate({ name: "Gand", country_code: "BE", lat: 0, lng: 0, wikidata_qid: "Q1296" }, known)?.id).toBe("ghent");
  });

  it("matches an alias in the same country", () => {
    expect(findDuplicate({ name: "Praha", country_code: "CZ", lat: 50.08, lng: 14.43 }, known)?.id).toBe("prague");
    expect(findDuplicate({ name: "Firenze", country_code: "IT", lat: 43.77, lng: 11.25 }, known)?.id).toBe("florence");
  });

  it("does not match a same-named place in another country", () => {
    expect(findDuplicate({ name: "Valencia", country_code: "VE", lat: 10.16, lng: -68.0 }, known)).toBeNull();
    expect(findDuplicate({ name: "Mérida", country_code: "ES", lat: 38.92, lng: -6.34 }, known)).toBeNull();
  });

  it("does not match a different nearby town", () => {
    expect(findDuplicate({ name: "Leuven", country_code: "BE", lat: 50.88, lng: 4.7 }, known)).toBeNull();
  });
});
