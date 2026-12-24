/**
 * The app's screens. Four you use every week sit in the bar; the rest are one
 * tap away under More. On phones the bar sits along the bottom of the screen.
 */
const SCREENS: Omit<NavLink, "current">[] = [
  { href: "/", label: "Map", group: "main" },
  { href: "/schedule", label: "Schedule", group: "main" },
  { href: "/city", label: "Cities", group: "main" },
  { href: "/budget", label: "Budget", group: "main" },
  { href: "/friends", label: "Friends", group: "more" },
  { href: "/stamps", label: "Stamps", group: "more" },
  { href: "/wrapped", label: "Semester recap", group: "more" },
];

/** Pages that live under a screen in the bar: a trip and its pass belong to the map. */
const SECTION: Record<string, string> = { "/trip": "/", "/trip/pass": "/" };

export interface NavLink {
  href: string;
  label: string;
  group: "main" | "more";
  /** "page" for the screen you are on; "section" when you are on a page inside it. */
  current?: "page" | "section";
}

/** Every screen, with the one you are on marked, so the bar never shifts between pages. */
export const navFrom = (current: string): NavLink[] => SCREENS.map((s) => ({ ...s, current: s.href === current ? "page" : s.href === SECTION[current] ? "section" : undefined }));
