import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@app/shared"],
  poweredByHeader: false,
  // The end-to-end tests build into their own folder so they never disturb a running dev server.
  distDir: process.env["NEXT_DIST_DIR"] ?? ".next",
};

export default config;
