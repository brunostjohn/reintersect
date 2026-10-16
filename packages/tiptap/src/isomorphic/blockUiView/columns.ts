import { BLOCK_UI_SPACING_PX } from "./spacing.ts";

export type ColumnCount = 2 | 3;

export interface ColumnTrackCountOptions {
  readonly count: ColumnCount;
  readonly width: number;
}

export const COLUMN_TRACK_MIN_PX = 200;

export const columnsMinWidth = (count: ColumnCount) =>
  count * COLUMN_TRACK_MIN_PX + (count - 1) * BLOCK_UI_SPACING_PX.group;

export const columnTrackCount = ({ count, width }: ColumnTrackCountOptions): 1 | ColumnCount =>
  width >= columnsMinWidth(count) ? count : 1;
