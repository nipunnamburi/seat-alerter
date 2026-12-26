import { loadEnvConfig } from "@next/env";
import path from "path";
import type { NextConfig } from "next";

loadEnvConfig(path.resolve(__dirname, ".."));

const nextConfig: NextConfig = {
  serverExternalPackages: ["playwright"],
  async rewrites() {
    const rawBackend = process.env.SEAT_WATCH_BACKEND_URL?.trim();
    let backend: string | undefined;
    // Render serves these routes itself. Only the Vercel frontend forwards them.
    if (process.env.VERCEL && rawBackend) {
      const target = new URL(rawBackend);
      const frontend = new URL(process.env.FRONTEND_URL || process.env.NEXT_APP_URL || "https://seat-alerter.vercel.app");
      if (target.protocol !== "https:" || target.pathname !== "/" || target.search || target.hash)
        throw new Error("SEAT_WATCH_BACKEND_URL must be an HTTPS service origin without a path or query.");
      if (target.host === frontend.host || target.hostname === "seat-alerter.vercel.app" ||
          target.hostname.endsWith(".vercel.app") || target.host === process.env.VERCEL_URL ||
          target.host === process.env.VERCEL_PROJECT_PRODUCTION_URL)
        throw new Error("SEAT_WATCH_BACKEND_URL must point to the Render backend, not this Vercel frontend.");
      backend = target.origin;
    }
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
