/** The app's screens, in the order they appear in the top bar. */
const SCREENS = [
  { href: "/", label: "Map" },
  { href: "/schedule", label: "Schedule" },
  { href: "/city", label: "Cities" },
  { href: "/budget", label: "Budget" },
  { href: "/friends", label: "Friends" },
  { href: "/stickers", label: "Stickers" },
];

export interface NavLink {
  href: string;
  label: string;
  /** The screen you are on: shown, marked, and not a way off the page. */
  current?: boolean;
}

/** Every screen, with the one you are on marked, so the bar never shifts between pages. */
export const navFrom = (current: string): NavLink[] => SCREENS.map((s) => ({ ...s, current: s.href === current }));
