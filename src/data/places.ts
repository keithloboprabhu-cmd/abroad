/**
 * Seeded places and neighborhoods for the first cities. Until the places
 * pipeline (OpenTripMap, Wikivoyage, OpenStreetMap via Supabase) is connected,
 * this hand-picked list is the whole catalog. Lodging prices are typical
 * nightly bands, not live quotes.
 */
import { RATES } from "@/data/rates";
import { convert } from "@/lib/budget";
import type { City, LodgingBand, Place, PlaceCategory } from "@/lib/model";

type PlaceRow = [name: string, category: PlaceCategory, lat: number, lon: number, minutes: number];
type BandRow = [name: string, note: string, hostel: number, privateRoom: number];

const PLACES: Record<string, PlaceRow[]> = {
  london: [
    ["British Museum", "museum", 51.5194, -0.127, 150],
    ["Tower Bridge", "sight", 51.5055, -0.0754, 45],
    ["Borough Market", "market", 51.5055, -0.091, 60],
    ["Tate Modern", "museum", 51.5076, -0.0994, 120],
    ["Hyde Park", "park", 51.5073, -0.1657, 60],
    ["Sky Garden", "view", 51.5112, -0.0835, 45],
  ],
  edinburgh: [
    ["Edinburgh Castle", "sight", 55.9486, -3.1999, 120],
    ["Arthur's Seat", "view", 55.9441, -3.1618, 120],
    ["Royal Mile", "sight", 55.95, -3.1883, 60],
    ["National Museum of Scotland", "museum", 55.9469, -3.1903, 120],
    ["Calton Hill", "view", 55.9553, -3.1827, 45],
    ["Dean Village", "sight", 55.952, -3.219, 45],
  ],
  dublin: [
    ["Trinity College and the Book of Kells", "sight", 53.3438, -6.2546, 90],
    ["Temple Bar", "food", 53.3455, -6.2642, 60],
    ["St Stephen's Green", "park", 53.3382, -6.2591, 45],
    ["Kilmainham Gaol", "museum", 53.3419, -6.3099, 90],
    ["Phoenix Park", "park", 53.3559, -6.3298, 90],
    ["EPIC The Irish Emigration Museum", "museum", 53.3482, -6.2476, 90],
  ],
  rome: [
    ["Colosseum", "sight", 41.8902, 12.4922, 120],
    ["Pantheon", "sight", 41.8986, 12.4769, 45],
    ["Trevi Fountain", "sight", 41.9009, 12.4833, 30],
    ["Vatican Museums", "museum", 41.9065, 12.4536, 180],
    ["Trastevere", "food", 41.8897, 12.47, 90],
    ["Villa Borghese", "park", 41.9142, 12.4923, 90],
  ],
  paris: [
    ["Eiffel Tower", "sight", 48.8584, 2.2945, 90],
    ["Louvre", "museum", 48.8606, 2.3376, 180],
    ["Sacré-Cœur and Montmartre", "view", 48.8867, 2.3431, 90],
    ["Le Marais", "food", 48.859, 2.362, 90],
    ["Musée d'Orsay", "museum", 48.86, 2.3266, 120],
    ["Luxembourg Gardens", "park", 48.8462, 2.3372, 60],
  ],
  amsterdam: [
    ["Rijksmuseum", "museum", 52.36, 4.8852, 150],
    ["Anne Frank House", "museum", 52.3752, 4.884, 75],
    ["Jordaan canals", "sight", 52.374, 4.88, 90],
    ["Vondelpark", "park", 52.358, 4.8686, 60],
    ["Albert Cuyp Market", "market", 52.3558, 4.8914, 60],
    ["NDSM Wharf", "sight", 52.401, 4.891, 90],
  ],
  lisbon: [
    ["Belém Tower", "sight", 38.6916, -9.216, 60],
    ["Alfama and Tram 28", "sight", 38.712, -9.13, 120],
    ["Miradouro da Senhora do Monte", "view", 38.719, -9.1326, 30],
    ["LX Factory", "market", 38.7035, -9.1787, 90],
    ["Jerónimos Monastery", "sight", 38.6979, -9.2068, 75],
    ["Time Out Market", "food", 38.7067, -9.1459, 60],
  ],
  barcelona: [
    ["Sagrada Família", "sight", 41.4036, 2.1744, 120],
    ["Park Güell", "park", 41.4145, 2.1527, 90],
    ["Gothic Quarter", "sight", 41.3833, 2.177, 90],
    ["La Boqueria", "market", 41.3817, 2.1716, 45],
    ["Barceloneta Beach", "park", 41.3784, 2.1925, 90],
    ["Bunkers del Carmel", "view", 41.4193, 2.1617, 60],
  ],
};

const BANDS: Record<string, BandRow[]> = {
  london: [
    ["Shoreditch", "Nightlife and street food, east of the center", 38, 120],
    ["King's Cross", "Best transport links", 42, 135],
    ["Camden", "Markets and music", 35, 110],
  ],
  edinburgh: [
    ["Old Town", "Walk to everything", 30, 100],
    ["New Town", "Quieter, near the station", 34, 115],
    ["Leith", "Cheaper, by the water", 26, 85],
  ],
  dublin: [
    ["Temple Bar", "Central and loud", 40, 140],
    ["Smithfield", "Good value, north of the river", 32, 110],
    ["Portobello", "Canal-side and calm", 34, 115],
  ],
  rome: [
    ["Monti", "Near the Colosseum, lots of bars", 34, 110],
    ["Trastevere", "Cobbled streets and late dinners", 32, 105],
    ["Termini", "Cheapest, by the main station", 26, 80],
  ],
  paris: [
    ["Le Marais", "Central, pricey, great food", 45, 150],
    ["Montmartre", "Hilltop views, a little out", 38, 120],
    ["Canal Saint-Martin", "Young and relaxed", 36, 115],
  ],
  amsterdam: [
    ["Jordaan", "Canals on your doorstep", 48, 160],
    ["De Pijp", "Markets and cafes", 42, 140],
    ["Noord", "Cheaper, a free ferry away", 34, 105],
  ],
  lisbon: [
    ["Alfama", "Old town on the hill", 24, 80],
    ["Bairro Alto", "Nightlife", 26, 85],
    ["Cais do Sodré", "By the river and the trains", 25, 82],
  ],
  barcelona: [
    ["Gothic Quarter", "Central and busy", 34, 115],
    ["Gràcia", "Local squares, calmer nights", 30, 100],
    ["El Born", "Bars and the park nearby", 33, 110],
  ],
};

/** Typical nightly prices by cost level, for cities without seeded neighborhoods. */
const GENERIC: Record<1 | 2 | 3, BandRow[]> = {
  1: [
    ["City center", "Typical for the center", 22, 70],
    ["Near the station", "Usually a little cheaper", 19, 60],
  ],
  2: [
    ["City center", "Typical for the center", 31, 102],
    ["Near the station", "Usually a little cheaper", 27, 88],
  ],
  3: [
    ["City center", "Typical for the center", 43, 142],
    ["Near the station", "Usually a little cheaper", 37, 122],
  ],
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function placesFor(city: City): Place[] {
  return (PLACES[city.id] ?? []).map(([name, category, lat, lon, minutes]) => ({
    id: `${city.id}:${slug(name)}`,
    cityId: city.id,
    name,
    category,
    lat,
    lon,
    minutes,
    source: "Seeded list",
    link: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`,
  }));
}

/** True when the neighborhoods are real seeded ones, not the generic fallback. */
export function hasSeededLodging(city: City): boolean {
  return Boolean(BANDS[city.id]);
}

/** With no hand-picked neighborhoods, the guide's hostel range gives two bands. */
function guideBands(city: City): BandRow[] | null {
  const kb = city.kb;
  if (!kb) return null;
  const eur = (n: number) => Math.round(convert(n, kb.costsCurrency, "EUR", RATES));
  const [low, high] = kb.hostelBed;
  return [
    ["A cheaper hostel", "The low end of the city's usual range", eur(low), eur(low * 2.6)],
    ["A central hostel", "Closer in, or a busier week", eur((low + high) / 2), eur(high * 2.2)],
  ];
}

export function lodgingFor(city: City): LodgingBand[] {
  const rows = BANDS[city.id] ?? guideBands(city) ?? GENERIC[city.costLevel];
  return rows.map(([name, note, hostel, privateRoom]) => ({
    id: `${city.id}:${slug(name)}`,
    cityId: city.id,
    name,
    note,
    hostel,
    privateRoom,
  }));
}

/** Read-more link for a city. */
export const wikivoyageLink = (city: City) => `https://en.wikivoyage.org/wiki/${encodeURIComponent(city.name.replace(/ /g, "_"))}`;
