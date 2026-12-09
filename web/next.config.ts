import type { NextConfig } from "next";

// For GitHub project Pages (user.github.io/<repo>/) set PAGES_BASE=/<repo>.
const base = process.env.PAGES_BASE ?? "";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  basePath: base || undefined,
  assetPrefix: base ? `${base}/` : undefined,
  turbopack: { root: process.cwd() },
  experimental: { agentUpgrade: "security" },
};

export default nextConfig;
