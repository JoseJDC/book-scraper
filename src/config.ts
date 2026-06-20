import "dotenv/config";

export const config = {
  proxy: {
    server: "http://proxy.scrape.do:8080",
    token: process.env["SCRAPE_TOKEN"] ?? "",
  },
  concurrency: {
    maxWorkers: 5,
    maxRetries: 3,
    retryBaseDelayMs: 2_000,
  },
  timeouts: {
    navigationMs: 8_000,
    categoryPageMs: 10_000,
  },
  files: {
    output: "enlaces_torrent.txt",
    progress: "progreso.json",
  },
  delays: {
    randomMin: 1_500,
    randomMax: 3_500,
  },
  userAgents: [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.4; rv:125.0) Gecko/20100101 Firefox/125.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  ],
  categoryUrls: [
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
    "https://www.epublibre.org/autor/index/1476",
  ],
} as const;
