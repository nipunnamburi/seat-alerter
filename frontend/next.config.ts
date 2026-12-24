import { loadEnvConfig } from "@next/env";
import path from "path";
import type { NextConfig } from "next";

loadEnvConfig(path.resolve(__dirname, ".."));

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.resolve(__dirname, ".."),
};

export default nextConfig;
