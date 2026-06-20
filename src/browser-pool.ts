import type { Browser } from "playwright";
import type { BrowserSlot } from "./types.js";
import { config } from "./config.js";

async function blockMedia(context: BrowserSlot["context"]): Promise<void> {
  await context.route("**/*", (route) => {
    const tipo = route.request().resourceType();
    if (["image", "media", "stylesheet", "font"].includes(tipo)) {
      return route.abort();
    }
    return route.continue();
  });
}

export async function createBrowserPool(
  browser: Browser,
  cantidad = config.concurrency.maxWorkers,
): Promise<BrowserSlot[]> {
  const pool: BrowserSlot[] = [];
  const shuffled = [...config.userAgents].sort(() => Math.random() - 0.5);

  for (let i = 0; i < cantidad; i++) {
    const ua = shuffled[i % shuffled.length]!;
    const context = await browser.newContext({
      userAgent: ua,
      ignoreHTTPSErrors: true,
    });

    await blockMedia(context);

    const page = await context.newPage();
    pool.push({ context, page, ua });
  }

  return pool;
}
