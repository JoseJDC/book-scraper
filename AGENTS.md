# AGENTS.md

## Setup
- `npm install`
- `npx playwright install chromium` (required before first run)
- Copy/verify `.env` has `SCRAPE_TOKEN` for the scrape.do proxy

## Run
- `npx ts-node book-scrape.ts`

## Key details
- **ESM** (`"type": "module"` in package.json) — use `import`/`export` syntax, not `require`
- **No build step** — ts-node runs TypeScript directly via `tsconfig.json`
- **No tests, no lint, no CI** configured
- The script scrapes magnet links from epublibre.org author pages using Playwright + Stealth plugin through a rotating proxy
- It is resumable: progress persists in `progreso.json`, output accumulates in `enlaces_torrent.txt` (alphabetically sorted, deduplicated)
- Ctrl+C triggers graceful shutdown with progress save
- Concurrency: 5 parallel browser contexts (`MAX_CONCURRENCIA`), each with a distinct User-Agent
- Failed URLs are not persisted as completed — they will be retried on the next run
- `enlaces_torrent.txt` and `progreso.json` are committed to git (they are data, not build artifacts)
