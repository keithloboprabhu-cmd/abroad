"use client";

import dynamic from "next/dynamic";

/** The globe needs WebGL, so it only ever renders in the browser. */
export const Globe = dynamic(() => import("@/globe/GlobeCanvas"), { ssr: false });
