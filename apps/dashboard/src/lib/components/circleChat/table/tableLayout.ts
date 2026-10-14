import type { CircleStatusOption } from "$lib/components/circleChat/types";
import { Array, String } from "effect";
import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
import { TABLE_COLUMN_IDS, type TableColumnId } from "./tableSort";

export const TABLE_ROW_HEIGHT = 40;

export const TABLE_HEADER_HEIGHT = 36;

export const TABLE_MIN_WIDTH = "min-w-[68rem]";

export const TABLE_COLUMN_WIDTHS: Record<TableColumnId, string> = {
  title: "min-w-0 flex-1",
  status: "w-40",
  phase: "w-28",
  waitingOn: "w-28",
  people: "w-20",
  messages: "w-24",
  lastActivity: "w-28",
  decision: "w-48",
};

export const TABLE_INSET = "px-4 max-md:px-3";

export const TABLE_CELL = "flex items-center pr-4 first:pl-2.5 last:pr-2.5";

export const tableColumnClass = (id: TableColumnId) =>
  id === "title" ? TABLE_COLUMN_WIDTHS.title : `shrink-0 ${TABLE_COLUMN_WIDTHS[id]}`;

type TableStatus = Pick<CircleStatusOption, "phase" | "label" | "state">;

const isCustomStatus = ({ phase, label, state }: TableStatus) =>
  state === "active" &&
  label !== null &&
  String.toLowerCase(String.trim(label)) !== String.toLowerCase(phaseLabel(phase));

const COLUMNS_WITHOUT_PHASE: ReadonlyArray<TableColumnId> = Array.filter(
  TABLE_COLUMN_IDS,
  (id) => id !== "phase",
);

export const tableColumns = (statuses: ReadonlyArray<TableStatus>) =>
  Array.some(statuses, isCustomStatus) ? TABLE_COLUMN_IDS : COLUMNS_WITHOUT_PHASE;
