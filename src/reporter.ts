import chalk from "chalk";
import cliProgress from "cli-progress";
import type { MagnetStats } from "./types.js";

export function printBanner(): void {
  console.log(chalk.bold.magenta("\n╔══════════════════════════════╗"));
  console.log(chalk.bold.magenta("║     📚 Book Scraper v2      ║"));
  console.log(chalk.bold.magenta("╚══════════════════════════════╝\n"));
}

export function createProgressBar(total: number): cliProgress.SingleBar {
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
  barra.start(total, 0);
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
