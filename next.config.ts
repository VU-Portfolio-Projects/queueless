import type { NextConfig } from "next";

// Tailwind runs through PostCSS (postcss.config.mjs) so dev (Turbopack) and the
// production build (webpack) use the same pipeline. A Turbopack-only loader left
// the webpack build unstyled.
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
