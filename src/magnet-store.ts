import type { IoAdapter, MagnetStats, MagnetStore, StatKind } from "./types.js";

export function createMagnetStore(io: IoAdapter, filePath: string): MagnetStore {
  let added = 0;
  let duplicated = 0;
  let reused = 0;

  const existing = io.read(filePath) ?? "";
  const set = new Set<string>(
    existing
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
  );
  const initial = set.size;

  function flushImpl(): void {
    const sorted = [...set].sort((a, b) => a.localeCompare(b));
    io.write(filePath, sorted.join("\n") + "\n");
  }

  return {
    add(magnet: string, opts?: { stat?: StatKind }): boolean {
      if (set.has(magnet)) {
        if (opts?.stat === "cache") {
          reused++;
        } else {
          duplicated++;
        }
        return false;
      }

      set.add(magnet);
      added++;
      flushImpl();
      return true;
    },

    flush(): void {
      flushImpl();
    },

    stats(): Readonly<MagnetStats> {
      return {
        initial,
        added,
        duplicated,
        reused,
        total: set.size,
      };
    },
  };
}
