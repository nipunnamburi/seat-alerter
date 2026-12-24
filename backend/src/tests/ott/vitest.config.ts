import { defineConfig } from "vitest/config";
import path from "node:path";
const root = path.resolve(__dirname,"../../../..");
export default defineConfig({
  test: {environment:"node",include:["backend/src/tests/ott/**/*.test.ts"]},
  resolve: {alias: {"@/shared":path.join(root,"shared/src"),"@/backend":path.join(root,"backend/src")}},
});
