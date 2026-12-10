import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // The sticker book became the stamp book; old links still land on it.
  async redirects() {
    return [{ source: "/stickers", destination: "/stamps", permanent: true }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
