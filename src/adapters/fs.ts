import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { IoAdapter } from "../types.js";

export function createFsAdapter(): IoAdapter {
  return {
    read(path: string): string | null {
      if (!existsSync(path)) return null;
      return readFileSync(path, "utf-8");
    },
    write(path: string, data: string): void {
      writeFileSync(path, data, "utf-8");
    },
  };
}
