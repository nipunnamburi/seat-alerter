import path from "node:path";
import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

loadEnvConfig(path.resolve(__dirname, "../.."));

// API-only service: no frontend directory, pages, or Vercel proxy rewrites.
const config: NextConfig = {
  serverExternalPackages: ["playwright"],
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
};
export default config;
