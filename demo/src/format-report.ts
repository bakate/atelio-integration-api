import type { DemoReport, SyncReport } from "./demo-sync.ts";

const COLUMNS = ["pages", "collected", "lost", "duplicated", "ghost"] as const;
const LABEL_WIDTH = 28;

const row = (label: string, cells: ReadonlyArray<string>): string =>
  label.padEnd(LABEL_WIDTH) +
  cells.map((cell, index) => cell.padStart(COLUMNS[index].length + 2))
    .join("");

const syncRow = (label: string, sync: SyncReport): string =>
  row(label, COLUMNS.map((column) => String(sync[column])));

/** The report, as it fits a 30-second terminal recording. */
export const formatReport = (
  { seed, division, changes, deletions, v1, v2 }: DemoReport,
  entryPoint: string,
): string =>
  [
    `demo-sync: the ${division} division, seed ${seed}, through ${entryPoint}`,
    `Between pages, a writer moves ${changes} tickets to their next state and deletes ${deletions}.`,
    "",
    row("", COLUMNS),
    syncRow("v1, offset, latest first", v1),
    syncRow("v2, cursor, with tombstones", v2),
    "",
    "lost: never returned · duplicated: returned twice in the same version",
    "ghost: deleted in Atelio, still in the copy",
  ].join("\n");

/** Whether v2 kept its promise: no lost ticket, no version twice, no ghost ticket. */
export const keepsThePromise = ({ lost, duplicated, ghost }: SyncReport) =>
  lost === 0 && duplicated === 0 && ghost === 0;
