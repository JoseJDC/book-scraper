import type { BrowserContext, Page } from "playwright";

export interface IoAdapter {
  read(path: string): string | null;
  write(path: string, data: string): void;
}

export interface MagnetStats {
  readonly initial: number;
  readonly added: number;
  readonly duplicated: number;
  readonly reused: number;
  readonly total: number;
}

export type StatKind = "scraped" | "cache";

export interface MagnetStore {
  add(magnet: string, opts?: { stat?: StatKind }): boolean;
  flush(): void;
  stats(): Readonly<MagnetStats>;
}

export interface BrowserSlot {
  context: BrowserContext;
  page: Page;
  ua: string;
}

export interface ProgressCategory {
  enlacesDetalle: string[];
  procesados: Record<string, string>;
}

export interface ProgressState {
  categorias: Record<string, ProgressCategory>;
  urlsGlobales: Record<string, string>;
}
