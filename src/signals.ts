export function setupGracefulShutdown(handler: () => Promise<void>): void {
  let shuttingDown = false;
  process.on("SIGINT", () => {
    if (shuttingDown) return;
    shuttingDown = true;
    handler().finally(() => process.exit(0));
  });
}
