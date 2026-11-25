/** The app's screens, in the order they appear in the top bar. */
const SCREENS = [
  { href: "/", label: "Map" },
  { href: "/schedule", label: "Schedule" },
  { href: "/city", label: "Cities" },
  { href: "/budget", label: "Budget" },
  { href: "/friends", label: "Friends" },
  { href: "/stickers", label: "Stickers" },
];

/** Links to every screen except the one you are on. */
export const navFrom = (current: string) => SCREENS.filter((s) => s.href !== current);
