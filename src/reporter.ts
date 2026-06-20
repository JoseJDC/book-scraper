import chalk from "chalk";
import cliProgress from "cli-progress";
import type { MagnetStats } from "./types.js";

export function printBanner(): void {
  console.log(chalk.bold.magenta("\n╔══════════════════════════════╗"));
  console.log(chalk.bold.magenta("║     📚 Book Scraper v2      ║"));
  console.log(chalk.bold.magenta("╚══════════════════════════════╝\n"));
}

export function createProgressBar(total: number, totalMagnets: number): cliProgress.SingleBar {
  const barra = new cliProgress.SingleBar(
    {
      format:
        chalk.cyan(" Progreso") +
        " |" +
        chalk.cyan("{bar}") +
        "| {percentage}% — {value}/{total} libros  magnets:{magnets}  [{eta_formatted}]",
      barCompleteChar: "█",
      barIncompleteChar: "░",
      hideCursor: true,
      clearOnComplete: false,
    },
    cliProgress.Presets.shades_classic,
  );
  barra.start(total, 0, { magnets: totalMagnets });
  return barra;
}

export function showSummary(stats: MagnetStats, outputFile: string): void {
  const separador = chalk.gray("─".repeat(42));
  console.log(`\n${separador}`);
  console.log(chalk.bold.white("  RESUMEN DE SESIÓN"));
  console.log(separador);
  console.log(chalk.blue(`  ℹ  Existentes antes      : ${stats.initial}`));
  console.log(chalk.green(`  ✔  Nuevos agregados       : ${stats.added}`));
  console.log(chalk.yellow(`  ⏭  Duplicados omitidos    : ${stats.duplicated}`));
  console.log(chalk.magenta(`  ⏩ Reutilizadas (caché)    : ${stats.reused}`));
  console.log(chalk.white(`  📦 Total en archivo       : ${stats.total}`));
  console.log(separador);
  if (stats.added > 0) {
    console.log(
      chalk.bold.green(
        `\n  ✔ Guardados en "${outputFile}" (ordenados alfabéticamente)\n`,
      ),
    );
  } else {
    console.log(
      chalk.bold.yellow("\n  ⚠  No se agregó ningún enlace nuevo.\n"),
    );
  }
}

export function logSection(title: string, url: string): void {
  const sep = chalk.gray("─".repeat(50));
  console.log(`\n${sep}`);
  console.log(chalk.bold.white(`  📂 ${title}`));
  console.log(chalk.gray(`  ${url}`));
  console.log(sep);
}

export function logInfo(msg: string, highlight?: string | number): void {
  const h = highlight != null ? chalk.cyan(` ${highlight}`) : "";
  console.log(chalk.blue(`  ℹ  ${msg}${h}`));
}

export function logResult(
  type: "added" | "reused" | "duplicate" | "error" | "retry",
  url: string,
  meta?: string | number,
): void {
  switch (type) {
    case "added":
      // silencioso — la barra de progreso y resumen final cubren esto
      break;
    case "reused":
      console.log(
        chalk.magenta(`  ⏩ ${meta ?? ""} reutilizadas de otras categorías`),
      );
      break;
    case "duplicate":
      // silencioso
      break;
    case "error":
      console.error(chalk.red(`  ✘ Sin magnet  — ${url}`));
      break;
    case "retry": {
      const info = meta ? `${meta} — ` : "";
      process.stdout.write(
        `  ↺ Reintento ${info}${url}\r`,
      );
      break;
    }
  }
}

export function logCategoryDone(
  categoryLabel: string,
  added: number,
  duplicates: number,
  errors: number,
): void {
  const sep = chalk.gray("─".repeat(50));
  console.log(`\n${sep}`);
  console.log(
    chalk.green(
      `  ✔ ${categoryLabel}: ${added} nuevos`,
    ) +
      (duplicates > 0 ? chalk.yellow(`, ${duplicates} dups`) : "") +
      (errors > 0 ? chalk.red(`, ${errors} errors`) : ""),
  );
  console.log(sep);
}

export function logError(context: string, error?: unknown): void {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  console.error(chalk.red(`\n  ✘ ${context}: ${msg}`));
}
