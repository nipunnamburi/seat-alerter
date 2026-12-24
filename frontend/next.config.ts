import { loadEnvConfig } from "@next/env";
import path from "path";
import type { NextConfig } from "next";

loadEnvConfig(path.resolve(__dirname, ".."));

const nextConfig: NextConfig = {
  serverExternalPackages: ["playwright"],
  async rewrites() {
    const backend = process.env.SEAT_WATCH_BACKEND_URL?.replace(/\/$/, "");
    return {
      beforeFiles: backend ? [
        { source: "/api/seat-watch", destination: `${backend}/api/seat-watch` },
        { source: "/api/seat-watch/:path*", destination: `${backend}/api/seat-watch/:path*` },
      ] : [],
      afterFiles: [],
      fallback: [],
    };
  },
  outputFileTracingRoot: path.resolve(__dirname, ".."),
};

export default nextConfig;
