import type { IoAdapter, ProgressState } from "./types.js";

export function createProgressStore(io: IoAdapter, filePath: string): ProgressStore {
  function load(): ProgressState {
    const raw = io.read(filePath);
    if (raw === null) {
      return { categorias: {}, urlsGlobales: {} };
    }

    try {
      const parsed = JSON.parse(raw) as Partial<ProgressState>;
      const state: ProgressState = {
        categorias: parsed.categorias ?? {},
        urlsGlobales: parsed.urlsGlobales ?? {},
      };

      if (
        Object.keys(state.urlsGlobales).length === 0 &&
        Object.keys(state.categorias).length > 0
      ) {
        for (const cat of Object.values(state.categorias)) {
          Object.assign(state.urlsGlobales, cat.procesados);
        }
      }

      for (const url of Object.keys(state.urlsGlobales)) {
        if (state.urlsGlobales[url] === null) {
          delete state.urlsGlobales[url];
        }
      }
      for (const cat of Object.values(state.categorias)) {
        for (const url of Object.keys(cat.procesados)) {
          if (cat.procesados[url] === null) {
            delete cat.procesados[url];
          }
        }
      }

      return state;
    } catch {
      return { categorias: {}, urlsGlobales: {} };
    }
  }

  function save(state: ProgressState): void {
    io.write(filePath, JSON.stringify(state, null, 2));
  }

  return { load, save };
}

export interface ProgressStore {
  load(): ProgressState;
  save(state: ProgressState): void;
}
