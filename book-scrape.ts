import chalk from "chalk";
import cliProgress from "cli-progress";
import "dotenv/config";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Browser, BrowserContext, Page } from "playwright";
import { chromium } from "playwright-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";

// ── 1. Stealth: registrar plugin anti-detección ──
chromium.use(StealthPlugin());

// ── Proxy rotativo (Scrape.do) ──
const PROXY_SERVER = "http://proxy.scrape.do:8080";
const PROXY_TOKEN = process.env["SCRAPE_TOKEN"] ?? "";

// ── Concurrencia: slots paralelos (límite del proxy) ──
const MAX_CONCURRENCIA = 5;
const MAX_REINTENTOS = 3;
const ARCHIVO_SALIDA = "enlaces_torrent.txt";
const ARCHIVO_PROGRESO = "progreso.json";

const paginasCategoria = [
  "https://www.epublibre.org/autor/index/2418",
  "https://www.epublibre.org/autor/index/6861",
  "https://www.epublibre.org/autor/index/14951",
  "https://www.epublibre.org/autor/index/2253",
  "https://www.epublibre.org/autor/index/32786",
  "https://www.epublibre.org/autor/index/978",
  "https://www.epublibre.org/autor/index/326",
  "https://www.epublibre.org/autor/index/346",
  "https://www.epublibre.org/autor/index/379",
  "https://www.epublibre.org/autor/index/343",
  "https://www.epublibre.org/autor/index/30977",
  "https://www.epublibre.org/autor/index/7070",
  "https://www.epublibre.org/autor/index/6774",
  "https://www.epublibre.org/autor/index/28325",
  "https://www.epublibre.org/autor/index/8324",
  "https://www.epublibre.org/autor/index/158",
  "https://www.epublibre.org/autor/index/1476"
];

// ── 2. Rotación de User-Agents ──
const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.4; rv:125.0) Gecko/20100101 Firefox/125.0",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
];

// ── 3. Comportamiento humano: espera aleatoria ──
function esperaAleatoria(min = 1500, max = 3500): Promise<void> {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ── 4. Pool de contextos reutilizables (1 por worker) ──
interface ContextoPool {
  context: BrowserContext;
  page: Page;
  ua: string;
}

async function crearPool(
  browser: Browser,
  cantidad = MAX_CONCURRENCIA,
): Promise<ContextoPool[]> {
  const pool: ContextoPool[] = [];
  const uasBarajados = [...USER_AGENTS].sort(() => Math.random() - 0.5);

  for (let i = 0; i < cantidad; i++) {
    const ua = uasBarajados[i % uasBarajados.length]!;

    const context = await browser.newContext({
      userAgent: ua,
      ignoreHTTPSErrors: true,
    });

    // ── 5. Optimización de Red ──
    await context.route("**/*", (route) => {
      const tipo = route.request().resourceType();
      if (["image", "media", "stylesheet", "font"].includes(tipo)) {
        return route.abort();
      }
      return route.continue();
    });

    const page = await context.newPage();
    pool.push({ context, page, ua });
  }

  return pool;
}

// ── Estado de progreso resumible ──
interface ProgresoCategoria {
  enlacesDetalle: string[];
  procesados: Record<string, string | null>; // url → magnet encontrado o null
}
interface ProgresoEstado {
  categorias: Record<string, ProgresoCategoria>;
  urlsGlobales: Record<string, string | null>; // caché global cross-categoría
}

function cargarProgreso(): ProgresoEstado {
  if (existsSync(ARCHIVO_PROGRESO)) {
    try {
      const data = JSON.parse(
        readFileSync(ARCHIVO_PROGRESO, "utf-8"),
      ) as Partial<ProgresoEstado>;
      const estado: ProgresoEstado = {
        categorias: data.categorias ?? {},
        urlsGlobales: data.urlsGlobales ?? {},
      };

      // Migración: construir urlsGlobales desde categorías existentes si está vacío
      if (
        Object.keys(estado.urlsGlobales).length === 0 &&
        Object.keys(estado.categorias).length > 0
      ) {
        for (const cat of Object.values(estado.categorias)) {
          Object.assign(estado.urlsGlobales, cat.procesados);
        }
      }

      // Limpiar nulls: los fallos anteriores NO se saltan, se reintentan
      for (const url of Object.keys(estado.urlsGlobales)) {
        if (estado.urlsGlobales[url] === null) {
          delete estado.urlsGlobales[url];
        }
      }
      for (const cat of Object.values(estado.categorias)) {
        for (const url of Object.keys(cat.procesados)) {
          if (cat.procesados[url] === null) {
            delete cat.procesados[url];
          }
        }
      }

      return estado;
    } catch {
      /* archivo corrupto → empezar limpio */
    }
  }
  return { categorias: {}, urlsGlobales: {} };
}

function guardarProgreso(estado: ProgresoEstado): void {
  try {
    writeFileSync(ARCHIVO_PROGRESO, JSON.stringify(estado, null, 2), "utf-8");
  } catch (err) {
    console.error(chalk.red("⚠ Error al guardar progreso:"), err);
  }
}

// ── Contadores de sesión ──
let magnetsIniciales = 0;
let magnetsNuevos = 0;
let magnetsDuplicados = 0;
let urlsReutilizadas = 0;

// ── Guardado incremental, ordenado y sin duplicados ──
const magnetsSet = new Set<string>(
  existsSync(ARCHIVO_SALIDA)
    ? readFileSync(ARCHIVO_SALIDA, "utf-8")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
    : [],
);
magnetsIniciales = magnetsSet.size;

function mostrarResumen(): void {
  const separador = chalk.gray("─".repeat(42));
  console.log(`\n${separador}`);
  console.log(chalk.bold.white("  RESUMEN DE SESIÓN"));
  console.log(separador);
  console.log(chalk.blue(`  ℹ  Existentes antes      : ${magnetsIniciales}`));
  console.log(chalk.green(`  ✔  Nuevos agregados       : ${magnetsNuevos}`));
  console.log(
    chalk.yellow(`  ⏭  Duplicados omitidos    : ${magnetsDuplicados}`),
  );
  console.log(
    chalk.magenta(`  ⏩ Reutilizadas (caché)    : ${urlsReutilizadas}`),
  );
  console.log(chalk.white(`  📦 Total en archivo       : ${magnetsSet.size}`));
  console.log(separador);
  if (magnetsNuevos > 0) {
    console.log(
      chalk.bold.green(
        `\n  ✔ Guardados en "${ARCHIVO_SALIDA}" (ordenados alfabéticamente)\n`,
      ),
    );
  } else {
    console.log(
      chalk.bold.yellow("\n  ⚠  No se agregó ningún enlace nuevo.\n"),
    );
  }
}

function flushMagnets(): void {
  const ordenados = [...magnetsSet].sort((a, b) => a.localeCompare(b));
  try {
    writeFileSync(ARCHIVO_SALIDA, ordenados.join("\n") + "\n", "utf-8");
  } catch (err) {
    console.error(`    ⚠️ Error al escribir ${ARCHIVO_SALIDA}:`, err);
  }
}

function guardarMagnet(magnet: string): boolean {
  if (magnetsSet.has(magnet)) {
    magnetsDuplicados++;
    return false;
  }
  magnetsSet.add(magnet);
  magnetsNuevos++;
  flushMagnets();
  return true;
}

// ── Extraer magnet de una URL de detalle (con reintentos) ──
async function extraerMagnet(
  slot: ContextoPool,
  urlDetalle: string,
): Promise<string | null> {
  for (let intento = 0; intento <= MAX_REINTENTOS; intento++) {
    try {
      await slot.page.goto(urlDetalle, { waitUntil: "domcontentloaded" });
      await slot.page.waitForSelector('a[href^="magnet:"]', {
        timeout: 8_000,
      });
      const magnet = await slot.page.$eval(
        'a[href^="magnet:"]',
        (el) => (el as HTMLAnchorElement).href,
      );
      return magnet || null;
    } catch {
      if (intento < MAX_REINTENTOS) {
        const espera = 2_000 * (intento + 1);
        process.stdout.write(
          chalk.yellow(
            `\n    ↺ Reintento ${intento + 1}/${MAX_REINTENTOS} en ${espera / 1_000}s — ${urlDetalle}\n`,
          ),
        );
        await new Promise<void>((r) => setTimeout(r, espera));
      }
    }
  }
  return null;
}

// ── Concurrencia controlada: N workers compiten por la cola ──
async function procesarConConcurrencia(
  pool: ContextoPool[],
  urls: string[],
  estado: ProgresoEstado,
  urlCategoria: string,
): Promise<void> {
  let indice = 0;
  const cat = estado.categorias[urlCategoria]!;

  const barra = new cliProgress.SingleBar(
    {
      format:
        chalk.cyan(" Progreso") +
        " |" +
        chalk.cyan("{bar}") +
        "| {percentage}% — {value}/{total} libros  [{eta_formatted}]",
      barCompleteChar: "█",
      barIncompleteChar: "░",
      hideCursor: true,
      clearOnComplete: false,
    },
    cliProgress.Presets.shades_classic,
  );

  barra.start(urls.length, 0);

  async function worker(slot: ContextoPool): Promise<void> {
    while (indice < urls.length) {
      const i = indice++;
      const url = urls[i]!;

      const magnet = await extraerMagnet(slot, url);

      // Solo persistir como completado si se encontró el magnet.
      // Si es null (fallo), NO guardar en progreso para que se reintente.
      if (magnet !== null) {
        cat.procesados[url] = magnet;
        estado.urlsGlobales[url] = magnet;
        guardarProgreso(estado);
      }

      barra.increment();

      if (magnet) {
        const nuevo = guardarMagnet(magnet);
        if (nuevo) {
          process.stdout.write(
            chalk.green(
              `\n    ✔ Magnet #${magnetsSet.size} guardado — ${url}\n`,
            ),
          );
        } else {
          process.stdout.write(chalk.yellow(`\n    ⏭  Duplicado — ${url}\n`));
        }
      } else {
        process.stdout.write(chalk.red(`\n    ✘ Sin magnet  — ${url}\n`));
      }

      await esperaAleatoria();
    }
  }

  await Promise.all(pool.map((slot) => worker(slot)));
  barra.stop();
}

// ── Función Principal ──
(async () => {
  console.log(chalk.bold.magenta("\n╔══════════════════════════════╗"));
  console.log(chalk.bold.magenta("║     📚 Book Scrapper v2      ║"));
  console.log(chalk.bold.magenta("╚══════════════════════════════╝\n"));

  if (magnetsIniciales > 0) {
    console.log(
      chalk.blue(
        `ℹ  ${magnetsIniciales} enlaces ya existentes en "${ARCHIVO_SALIDA}"`,
      ),
    );
  }

  const estado = cargarProgreso();
  let browserRef: Browser | null = null;

  // ── Guardar y salir limpiamente ante Ctrl+C ──
  process.on("SIGINT", async () => {
    console.log(
      chalk.yellow("\n\n⚠  Interrumpido. Guardando progreso y saliendo..."),
    );
    flushMagnets();
    guardarProgreso(estado);
    mostrarResumen();
    if (browserRef) await browserRef.close().catch(() => {});
    process.exit(0);
  });

  const browser = await chromium.launch({
    headless: true,
    proxy: {
      server: PROXY_SERVER,
      username: PROXY_TOKEN,
      password: "",
    },
  });
  browserRef = browser;

  const pool = await crearPool(browser);
  console.log(
    chalk.cyan(
      `🕵  Pool: ${pool.length} workers concurrentes con UAs distintos\n`,
    ),
  );

  try {
    for (const urlCategoria of paginasCategoria) {
      const { page } = pool[0]!;

      console.log(
        chalk.bold(`\n📂 Categoría: ${chalk.underline(urlCategoria)}`),
      );

      // ── Reutilizar URLs de detalle cacheadas (evita re-scraping) ──
      let catProgreso = estado.categorias[urlCategoria];
      let enlacesDetalle: string[];

      if (catProgreso && catProgreso.enlacesDetalle.length > 0) {
        enlacesDetalle = catProgreso.enlacesDetalle;
        console.log(
          chalk.blue(
            `ℹ  ${enlacesDetalle.length} URLs en caché — se omite el scraping de la página de categoría`,
          ),
        );
      } else {
        await page.goto(urlCategoria, { waitUntil: "domcontentloaded" });

        const selectorFilas =
          ".contenido table .ali_justi table tr:has(img.img_idioma)";

        try {
          await page.waitForSelector(selectorFilas, { timeout: 10_000 });
        } catch {
          console.log(
            chalk.yellow("⚠  Sin filas en esta categoría, saltando..."),
          );
          continue;
        }

        enlacesDetalle = await page.$$eval(selectorFilas, (elementos) => {
          return elementos
            .filter((fila) => {
              const idioma =
                fila
                  .querySelector("img.img_idioma")
                  ?.getAttribute("data-original-title") ?? "";
              return idioma.toLowerCase().includes("español");
            })
            .map((fila) => {
              const enlace =
                (fila.querySelector(
                  "td.negrita.pad_l_2 a",
                ) as HTMLAnchorElement) || null;
              return enlace?.href;
            })
            .filter((url): url is string => !!url);
        });

        // Persistir URLs de detalle para no repetir este scraping
        estado.categorias[urlCategoria] = {
          enlacesDetalle,
          procesados: {},
        };
        catProgreso = estado.categorias[urlCategoria]!;
        guardarProgreso(estado);
      }

      // ── URLs ya completadas con éxito en esta categoría (ejecuciones anteriores) ──
      // ── URLs completadas con éxito en OTRA categoría (caché global cross-categoría) ──
      // Nota: los null (fallos) nunca se guardan, así que siempre vuelven a intentarse.
      const desdeCache = enlacesDetalle.filter(
        (url) =>
          !(url in catProgreso!.procesados) &&
          url in estado.urlsGlobales &&
          estado.urlsGlobales[url] !== null,
      );

      // ── URLs que aún no se han completado con éxito en ningún lado ──
      const pendientes = enlacesDetalle.filter(
        (url) =>
          !(url in catProgreso!.procesados) &&
          !(url in estado.urlsGlobales),
      );

      // Aplicar caché cross-categoría sin hacer ninguna request al proxy
      if (desdeCache.length > 0) {
        console.log(
          chalk.magenta(
            `⏩ ${desdeCache.length} URLs reutilizadas de otras categorías (sin request al proxy)`,
          ),
        );
        for (const url of desdeCache) {
          const magnet = estado.urlsGlobales[url]!; // garantizado non-null por el filtro
          catProgreso!.procesados[url] = magnet;
          urlsReutilizadas++;
          guardarMagnet(magnet);
        }
        guardarProgreso(estado);
      }

      if (pendientes.length === 0 && desdeCache.length === 0) {
        console.log(
          chalk.green(
            `✔  Todos los libros de esta categoría ya están procesados`,
          ),
        );
        continue;
      }

      if (pendientes.length === 0) {
        console.log(chalk.green(`✔  No hay URLs pendientes en esta categoría`));
        continue;
      }

      console.log(
        chalk.cyan(
          `📋 ${pendientes.length} pendientes de ${enlacesDetalle.length} totales (${MAX_CONCURRENCIA} en paralelo)\n`,
        ),
      );

      await procesarConConcurrencia(pool, pendientes, estado, urlCategoria);
    }

    for (const { context } of pool) {
      await context.close();
    }

    mostrarResumen();
  } catch (error) {
    console.error(chalk.red("\n✘ Error general:"), error);
    flushMagnets();
    guardarProgreso(estado);
  } finally {
    await browser.close();
  }
})();
