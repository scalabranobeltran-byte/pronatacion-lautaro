import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src"), "server-only": path.resolve(__dirname, "tests/empty.ts") } },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 20000, hookTimeout: 30000,
    fileParallelism: false } // todos los archivos comparten la base local y cada uno limpia sus datos al terminar,
});
