/**
 * Booking deep links. Abroad! never books anything itself: it sends you to
 * the search page of a site you already know, with the route and dates filled in.
 */
import type { City, ISODate } from "./model";

export interface DeepLink {
  site: string;
  url: string;
}

const ddmm = (d: ISODate) => d.slice(8, 10) + d.slice(5, 7);
const yymmdd = (d: ISODate) => d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10);

export function flightLinks(from: City, to: City, depart: ISODate, back: ISODate): DeepLink[] {
  const q = `Flights from ${from.name} to ${to.name} on ${depart} through ${back}`;
  return [
    { site: "Aviasales", url: `https://www.aviasales.com/search/${from.code}${ddmm(depart)}${to.code}${ddmm(back)}1` },
    { site: "Google Flights", url: `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}` },
    {
      site: "Skyscanner",
      url: `https://www.skyscanner.net/transport/flights/${from.code.toLowerCase()}/${to.code.toLowerCase()}/${yymmdd(depart)}/${yymmdd(back)}/`,
    },
  ];
}

export function stayLinks(city: City, checkIn: ISODate, checkOut: ISODate): DeepLink[] {
  const place = `${city.name}, ${city.country}`;
  return [
    {
      site: "Hostelworld",
      url: `https://www.hostelworld.com/pwa/wds/s?q=${encodeURIComponent(place)}&from=${checkIn}&to=${checkOut}&guests=1`,
    },
    {
      site: "Booking",
      url: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(place)}&checkin=${checkIn}&checkout=${checkOut}&group_adults=1&no_rooms=1`,
    },
    {
      site: "Airbnb",
      url: `https://www.airbnb.com/s/${encodeURIComponent(`${city.name}--${city.country}`)}/homes?checkin=${checkIn}&checkout=${checkOut}&adults=1`,
    },
  ];
}
