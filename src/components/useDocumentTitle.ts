"use client";

import { useEffect } from "react";

/**
 * Names the browser tab after what the page is showing ("Rome trip"), where the
 * route's own title can only be generic ("Plan a trip"). Leave it out to keep the route's title.
 *
 * The route's title is re-applied whenever the address changes (opening a guide topic, moving
 * between trip steps), so this watches the tab's title and puts its own back.
 */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (!title) return;
    const want = `${title} | Abroad!`;
    const apply = () => {
      if (document.title !== want) document.title = want;
    };
    apply();
    const watch = new MutationObserver(apply);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [title]);
}
