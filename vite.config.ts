import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const localeEntries = JSON.parse(
  readFileSync(resolve(__dirname, "locale-entries.json"), "utf8"),
) as Record<string, string>;

export default defineConfig({
  build: {
    rollupOptions: {
      input: localeEntries,
    },
  },
});
