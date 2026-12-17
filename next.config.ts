import type { NextConfig } from "next";

const isolatedBuildDir = process.env.CYFER_NEXT_DIST_DIR;
const nextConfig: NextConfig = {
  distDir: isolatedBuildDir && /^[A-Za-z0-9_-]+$/.test(isolatedBuildDir) ? isolatedBuildDir : ".next",
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    optimizePackageImports: ["lucide-react"],
    webpackBuildWorker: process.env.CYFER_DISABLE_BUILD_WORKER === "1" ? false : undefined,
  },
};

export default nextConfig;
