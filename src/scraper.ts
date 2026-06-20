import type { BrowserSlot } from "./types.js";
import { config } from "./config.js";
import { logResult } from "./reporter.js";

export async function randomDelay(
  min = config.delays.randomMin,
  max = config.delays.randomMax,
): Promise<void> {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function extractMagnet(
  slot: BrowserSlot,
  urlDetalle: string,
): Promise<string | null> {
  for (let intento = 0; intento <= config.concurrency.maxRetries; intento++) {
    try {
      await slot.page.goto(urlDetalle, { waitUntil: "domcontentloaded" });
      await slot.page.waitForSelector('a[href^="magnet:"]', {
        timeout: config.timeouts.navigationMs,
      });
      const magnet = await slot.page.$eval(
        'a[href^="magnet:"]',
        (el) => (el as HTMLAnchorElement).href,
      );
      return magnet || null;
    } catch {
      if (intento < config.concurrency.maxRetries) {
        const espera = config.concurrency.retryBaseDelayMs * (intento + 1);
        logResult(
          "retry",
          urlDetalle,
          `${intento + 1}/${config.concurrency.maxRetries} ${espera / 1000}s`,
        );
        await new Promise<void>((r) => setTimeout(r, espera));
      }
    }
  }
  return null;
}

const ROW_SELECTOR = ".contenido table .ali_justi table tr:has(img.img_idioma)";

export async function extractDetailUrls(
  page: BrowserSlot["page"],
  urlCategoria: string,
): Promise<string[]> {
  await page.goto(urlCategoria, { waitUntil: "domcontentloaded" });

  try {
    await page.waitForSelector(ROW_SELECTOR, {
      timeout: config.timeouts.categoryPageMs,
    });
  } catch {
    return [];
  }

  const enlaces = await page.$$eval(ROW_SELECTOR, (elementos) => {
    return elementos
      .filter((fila) => {
        const idioma =
          fila
            .querySelector("img.img_idioma")
            ?.getAttribute("data-original-title") ?? "";
        return idioma.toLowerCase().includes("español");
      })
      .map((fila) => {
        const enlace = fila.querySelector(
          "td.negrita.pad_l_2 a",
        ) as HTMLAnchorElement | null;
        return enlace?.href;
      })
      .filter((url): url is string => !!url);
  });

  return enlaces;
}
