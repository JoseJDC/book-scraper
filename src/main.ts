import { chromium } from "playwright-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import { createFsAdapter } from "./adapters/fs.js";
import { createMagnetStore } from "./magnet-store.js";
import { createProgressStore } from "./progress-store.js";
import { config } from "./config.js";
import { createBrowserPool } from "./browser-pool.js";
import { extractMagnet, extractDetailUrls, randomDelay } from "./scraper.js";
import { runParallel } from "./concurrency.js";
import {
  printBanner,
  createProgressBar,
  showSummary,
  logSection,
  logInfo,
  logResult,
  logCategoryDone,
  logError,
} from "./reporter.js";
import { setupGracefulShutdown } from "./signals.js";
import type { ProgressState } from "./types.js";

chromium.use(StealthPlugin());

async function main(): Promise<void> {
  printBanner();

  const io = createFsAdapter();
  const store = createMagnetStore(io, config.files.output);
  const progress = createProgressStore(io, config.files.progress);
  const state: ProgressState = progress.load();

  const statsIniciales = store.stats();
  if (statsIniciales.initial > 0) {
    logInfo("enlaces existentes en", config.files.output);
  }

  const browser = await chromium.launch({
    headless: true,
    proxy: {
      server: config.proxy.server,
      username: config.proxy.token,
      password: "",
    },
  });

  setupGracefulShutdown(async () => {
    store.flush();
    progress.save(state);
    showSummary(store.stats(), config.files.output);
    await browser.close();
  });

  const pool = await createBrowserPool(browser);
  logInfo("Pool:", `${pool.length} workers`);

  try {
    for (const urlCategoria of config.categoryUrls) {
      logSection("Categoría", urlCategoria);

      let enlacesDetalle: string[];
      const catProgreso = state.categorias[urlCategoria];

      if (catProgreso && catProgreso.enlacesDetalle.length > 0) {
        enlacesDetalle = catProgreso.enlacesDetalle;
        logInfo("URLs en caché", enlacesDetalle.length);
      } else {
        enlacesDetalle = await extractDetailUrls(pool[0]!.page, urlCategoria);
        if (enlacesDetalle.length === 0) {
          logInfo("sin filas en esta categoría, saltando");
          continue;
        }
        state.categorias[urlCategoria] = { enlacesDetalle, procesados: {} };
        progress.save(state);
      }

      const cat = state.categorias[urlCategoria]!;

      const desdeCache = enlacesDetalle.filter(
        (url) => !(url in cat.procesados) && url in state.urlsGlobales,
      );

      const pendientes = enlacesDetalle.filter(
        (url) => !(url in cat.procesados) && !(url in state.urlsGlobales),
      );

      if (desdeCache.length > 0) {
        logResult("reused", "", desdeCache.length);
        for (const url of desdeCache) {
          const magnet = state.urlsGlobales[url]!;
          cat.procesados[url] = magnet;
          store.add(magnet, { stat: "cache" });
        }
        progress.save(state);
      }

      if (pendientes.length === 0 && desdeCache.length === 0) {
        logInfo("todos los libros ya procesados");
        continue;
      }

      if (pendientes.length === 0) {
        logInfo("no hay URLs pendientes en esta categoría");
        continue;
      }

      logInfo("pendientes:", `${pendientes.length} de ${enlacesDetalle.length}`);
      const barra = createProgressBar(pendientes.length, store.stats().total);

      let catAdded = 0;
      let catDups = 0;
      let catErrors = 0;

      await runParallel(pool, pendientes, async (slot, url) => {
        const magnet = await extractMagnet(slot, url);
        barra.increment();

        if (magnet) {
          let nuevo = false;
          try {
            nuevo = store.add(magnet);
          } catch {
            logResult("error", url);
            store.flush();
            nuevo = true;
          }

          cat.procesados[url] = magnet;
          state.urlsGlobales[url] = magnet;
          progress.save(state);

          barra.update({ magnets: store.stats().total });

          if (nuevo) {
            catAdded++;
          } else {
            catDups++;
          }
        } else {
          catErrors++;
          logResult("error", url);
        }

        await randomDelay();
      });

      barra.stop();
      logCategoryDone(urlCategoria, catAdded, catDups, catErrors);
    }

    for (const { context } of pool) {
      await context.close();
    }

    showSummary(store.stats(), config.files.output);
  } catch (error) {
    logError("Error general", error);
    store.flush();
    progress.save(state);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  logError("Fatal", error);
  process.exit(1);
});
