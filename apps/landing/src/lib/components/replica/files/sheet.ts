import type { StorySheet } from "$lib/story/types";

export const SNAPSHOT_ROWS = 16;

export const SNAPSHOT_COLUMNS = 5;

export const sheetRows = (sheet: StorySheet, name: string) => {
  if (name !== sheet.sheets[0]) return sheet.rawRows;

  const steps: readonly (readonly string[])[] = [
    sheet.header,
    ...sheet.rows.map((row) => [row.step, `${row.started}`, `${row.finished}`, row.rate]),
  ];

  return steps;
};

export const sheetWidth = (rows: readonly (readonly string[])[]) =>
  rows.reduce((widest, row) => Math.max(widest, row.length), 1);

export const columnLetter = (index: number) => String.fromCharCode(65 + index);
