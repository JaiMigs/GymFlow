import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "drizzle-kit";

function loadLocalEnvIfNeeded(): void {
  if (process.env.DIRECT_URL || process.env.DATABASE_URL) {
    return;
  }
  const loadEnvFile = (process as NodeJS.Process & {
    loadEnvFile?: (path?: string) => void;
  }).loadEnvFile;

  if (typeof loadEnvFile !== "function") {
    return;
  }

  for (const filename of [".env.local", ".env"]) {
    const filePath = resolve(process.cwd(), filename);
    if (existsSync(filePath)) {
      try {
        loadEnvFile(filePath);
      } catch {
        // Ignore malformed or unreadable env files during config evaluation
      }
    }
  }
}

loadLocalEnvIfNeeded();

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
  verbose: true,
  strict: true,
});
