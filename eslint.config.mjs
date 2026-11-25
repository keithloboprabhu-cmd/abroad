import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // three.js objects (uniforms, materials, cameras) are mutable by design and
    // get updated every frame, which the React Compiler immutability rule
    // cannot model. The rule stays on for all ordinary UI code.
    files: ["src/globe/**/*.{ts,tsx}"],
    rules: { "react-hooks/immutability": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Deno code, checked by Supabase's own tooling.
    "supabase/functions/**",
    // The service worker runs in its own global scope.
    "public/sw.js",
  ]),
]);

export default eslintConfig;
