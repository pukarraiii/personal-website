import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@app/shared"],
  poweredByHeader: false,
};

export default config;
