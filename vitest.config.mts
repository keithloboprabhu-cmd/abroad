import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: "@kb/schema", replacement: at("./packages/kb-schema/src/index.ts") },
      { find: "@", replacement: at("./src") },
    ],
  },
  test: {
    include: ["src/**/*.test.ts", "packages/**/*.test.ts", "scripts/**/*.test.ts"],
    environment: "node",
  },
});
