import chalk from "chalk";
import { chromium } from "playwright-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import { createFsAdapter } from "./adapters/fs.js";
import { createMagnetStore } from "./magnet-store.js";
import { createProgressStore } from "./progress-store.js";
import { config } from "./config.js";
import { createBrowserPool } from "./browser-pool.js";
import { extractMagnet, extractDetailUrls, randomDelay } from "./scraper.js";
import { runParallel } from "./concurrency.js";
import { printBanner, createProgressBar, showSummary } from "./reporter.js";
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
    console.log(
      chalk.blue(
        `ℹ  ${statsIniciales.initial} enlaces ya existentes en "${config.files.output}"`,
      ),
    );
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
  console.log(
    chalk.cyan(
      `🕵  Pool: ${pool.length} workers concurrentes con UAs distintos\n`,
    ),
  );

  try {
    for (const urlCategoria of config.categoryUrls) {
      const { page } = pool[0]!;
      console.log(
        chalk.bold(`\n📂 Categoría: ${chalk.underline(urlCategoria)}`),
      );

      let enlacesDetalle: string[];
      const catProgreso = state.categorias[urlCategoria];

      if (catProgreso && catProgreso.enlacesDetalle.length > 0) {
        enlacesDetalle = catProgreso.enlacesDetalle;
        console.log(
          chalk.blue(
            `ℹ  ${enlacesDetalle.length} URLs en caché — se omite el scraping de la página de categoría`,
          ),
        );
      } else {
        enlacesDetalle = await extractDetailUrls(page, urlCategoria);
        if (enlacesDetalle.length === 0) {
          console.log(
            chalk.yellow("⚠  Sin filas en esta categoría, saltando..."),
          );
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
        console.log(
          chalk.magenta(
            `⏩ ${desdeCache.length} URLs reutilizadas de otras categorías (sin request al proxy)`,
          ),
        );
        for (const url of desdeCache) {
          const magnet = state.urlsGlobales[url]!;
          cat.procesados[url] = magnet;
          store.add(magnet, { stat: "cache" });
        }
        progress.save(state);
      }

      if (pendientes.length === 0 && desdeCache.length === 0) {
        console.log(
          chalk.green(
            "✔  Todos los libros de esta categoría ya están procesados",
          ),
        );
        continue;
      }

      if (pendientes.length === 0) {
        console.log(chalk.green("✔  No hay URLs pendientes en esta categoría"));
        continue;
      }

      console.log(
        chalk.cyan(
          `📋 ${pendientes.length} pendientes de ${enlacesDetalle.length} totales (${config.concurrency.maxWorkers} en paralelo)\n`,
        ),
      );

      const barra = createProgressBar(pendientes.length);

      await runParallel(pool, pendientes, async (slot, url) => {
        const magnet = await extractMagnet(slot, url);
        barra.increment();

        if (magnet) {
          let nuevo = false;
          try {
            nuevo = store.add(magnet);
          } catch {
            process.stdout.write(
              chalk.red(
                `\n    ⚠ Error al escribir ${config.files.output}, reintentando...\n`,
              ),
            );
            store.flush();
            nuevo = true;
          }

          cat.procesados[url] = magnet;
          state.urlsGlobales[url] = magnet;
          progress.save(state);

          if (nuevo) {
            process.stdout.write(
              chalk.green(
                `\n    ✔ Magnet #${store.stats().total} guardado — ${url}\n`,
              ),
            );
          } else {
            process.stdout.write(chalk.yellow(`\n    ⏭  Duplicado — ${url}\n`));
          }
        } else {
          process.stdout.write(chalk.red(`\n    ✘ Sin magnet  — ${url}\n`));
        }

        await randomDelay();
      });

      barra.stop();
    }

    for (const { context } of pool) {
      await context.close();
    }

    showSummary(store.stats(), config.files.output);
  } catch (error) {
    console.error(chalk.red("\n✘ Error general:"), error);
    store.flush();
    progress.save(state);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(chalk.red("Fatal error:"), error);
  process.exit(1);
});
