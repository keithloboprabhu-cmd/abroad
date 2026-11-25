/**
 * City catalog: the places you can live in or put on a wishlist.
 * Seeded with London, Edinburgh, Dublin and Rome first, then other major
 * study-abroad cities. Temperatures are long-run monthly average highs.
 */
import type { AccentName } from "@/design/tokens";
import type { City } from "@/lib/model";

type Row = [
  id: string,
  name: string,
  country: string,
  lat: number,
  lon: number,
  tz: string,
  airports: string,
  highs: number[],
  code: string,
  costLevel: 1 | 2 | 3,
];

const ROWS: Row[] = [
  ["london", "London", "United Kingdom", 51.5074, -0.1278, "Europe/London", "LHR LGW STN", [8, 9, 12, 15, 18, 21, 24, 23, 20, 16, 11, 9], "LON", 3],
  ["edinburgh", "Edinburgh", "United Kingdom", 55.9533, -3.1883, "Europe/London", "EDI", [7, 7, 9, 12, 15, 17, 19, 19, 17, 13, 9, 7], "EDI", 2],
  ["dublin", "Dublin", "Ireland", 53.3498, -6.2603, "Europe/Dublin", "DUB", [8, 8, 10, 12, 15, 18, 20, 19, 17, 14, 10, 8], "DUB", 3],
  ["rome", "Rome", "Italy", 41.9028, 12.4964, "Europe/Rome", "FCO CIA", [12, 13, 17, 19, 24, 28, 31, 31, 27, 22, 17, 13], "ROM", 2],
  ["paris", "Paris", "France", 48.8566, 2.3522, "Europe/Paris", "CDG ORY", [7, 8, 12, 16, 20, 23, 25, 25, 21, 16, 11, 8], "PAR", 3],
  ["barcelona", "Barcelona", "Spain", 41.3874, 2.1686, "Europe/Madrid", "BCN", [14, 15, 17, 19, 22, 26, 29, 29, 26, 22, 17, 14], "BCN", 2],
  ["madrid", "Madrid", "Spain", 40.4168, -3.7038, "Europe/Madrid", "MAD", [10, 12, 16, 18, 23, 29, 33, 32, 27, 20, 13, 10], "MAD", 2],
  ["florence", "Florence", "Italy", 43.7696, 11.2558, "Europe/Rome", "FLR PSA", [11, 13, 16, 20, 25, 29, 32, 32, 27, 21, 15, 11], "FLR", 2],
  ["amsterdam", "Amsterdam", "Netherlands", 52.3676, 4.9041, "Europe/Amsterdam", "AMS", [6, 7, 10, 14, 18, 20, 22, 22, 19, 15, 10, 7], "AMS", 3],
  ["berlin", "Berlin", "Germany", 52.52, 13.405, "Europe/Berlin", "BER", [3, 5, 9, 15, 20, 23, 25, 25, 20, 14, 8, 4], "BER", 2],
  ["prague", "Prague", "Czechia", 50.0755, 14.4378, "Europe/Prague", "PRG", [3, 5, 10, 15, 20, 23, 25, 25, 20, 14, 7, 3], "PRG", 1],
  ["vienna", "Vienna", "Austria", 48.2082, 16.3738, "Europe/Vienna", "VIE", [3, 6, 11, 16, 21, 25, 27, 27, 21, 15, 8, 4], "VIE", 2],
  ["copenhagen", "Copenhagen", "Denmark", 55.6761, 12.5683, "Europe/Copenhagen", "CPH", [3, 3, 6, 11, 16, 20, 22, 22, 17, 12, 7, 4], "CPH", 3],
  ["lisbon", "Lisbon", "Portugal", 38.7223, -9.1393, "Europe/Lisbon", "LIS", [15, 16, 19, 20, 22, 26, 28, 29, 27, 22, 18, 15], "LIS", 1],
  ["athens", "Athens", "Greece", 37.9838, 23.7275, "Europe/Athens", "ATH", [13, 14, 16, 20, 25, 30, 33, 33, 29, 23, 18, 14], "ATH", 1],
  ["budapest", "Budapest", "Hungary", 47.4979, 19.0402, "Europe/Budapest", "BUD", [3, 6, 11, 17, 22, 26, 28, 28, 23, 16, 9, 4], "BUD", 1],
  ["milan", "Milan", "Italy", 45.4642, 9.19, "Europe/Rome", "MXP LIN BGY", [7, 10, 15, 18, 23, 27, 30, 29, 25, 18, 12, 7], "MIL", 2],
  ["venice", "Venice", "Italy", 45.4408, 12.3155, "Europe/Rome", "VCE", [7, 9, 13, 17, 22, 26, 29, 28, 24, 18, 12, 8], "VCE", 3],
  ["munich", "Munich", "Germany", 48.1351, 11.582, "Europe/Berlin", "MUC", [3, 5, 10, 14, 19, 22, 24, 24, 19, 14, 7, 4], "MUC", 2],
  ["brussels", "Brussels", "Belgium", 50.8503, 4.3517, "Europe/Brussels", "BRU", [6, 7, 11, 14, 18, 21, 23, 23, 20, 15, 10, 7], "BRU", 2],
  ["stockholm", "Stockholm", "Sweden", 59.3293, 18.0686, "Europe/Stockholm", "ARN", [0, 1, 4, 10, 16, 21, 23, 22, 16, 10, 5, 2], "STO", 3],
  ["seville", "Seville", "Spain", 37.3891, -5.9845, "Europe/Madrid", "SVQ", [16, 18, 22, 24, 28, 33, 36, 36, 32, 26, 20, 17], "SVQ", 1],
  ["porto", "Porto", "Portugal", 41.1579, -8.6291, "Europe/Lisbon", "OPO", [14, 15, 17, 18, 20, 23, 25, 26, 24, 21, 17, 14], "OPO", 1],
  ["nice", "Nice", "France", 43.7102, 7.262, "Europe/Paris", "NCE", [13, 13, 15, 17, 21, 24, 27, 28, 25, 21, 17, 14], "NCE", 2],
  ["krakow", "Kraków", "Poland", 50.0647, 19.945, "Europe/Warsaw", "KRK", [2, 4, 9, 15, 20, 23, 25, 25, 19, 14, 7, 3], "KRK", 1],
  ["zurich", "Zurich", "Switzerland", 47.3769, 8.5417, "Europe/Zurich", "ZRH", [4, 6, 11, 15, 19, 23, 25, 24, 20, 14, 8, 4], "ZRH", 3],
];

/** Hand-picked where a city has a strong color of its own; the rest cycle. */
const ACCENT_OVERRIDE: Record<string, AccentName> = {
  london: "coral",
  edinburgh: "lilac",
  dublin: "mint",
  rome: "coral",
  paris: "sky",
  barcelona: "sunflower",
  amsterdam: "sunflower",
  lisbon: "mint",
};
const CYCLE: AccentName[] = ["sky", "coral", "sunflower", "mint", "lilac"];

export const CITY_LIST: City[] = ROWS.map(([id, name, country, lat, lon, tz, airports, highs, code, costLevel], i) => ({
  id,
  name,
  country,
  lat,
  lon,
  tz,
  airports: airports.split(" "),
  highs,
  code,
  costLevel,
  accent: ACCENT_OVERRIDE[id] ?? CYCLE[i % CYCLE.length],
}));

export const CITIES: Record<string, City> = Object.fromEntries(CITY_LIST.map((c) => [c.id, c]));
