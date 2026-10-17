import type { getCircleChatConversationsPageQuery } from "@reintersect/zero";
import type { CircleStatusOption } from "@/components/chat/model/cardTypes";
import type { TableItem } from "./tableItem";
import { LOOP_PHASES } from "@reintersect/effect/schema";
import { Array, Option, Order, pipe, String } from "effect";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";

type ConversationsSortArgs = Pick<
  Parameters<typeof getCircleChatConversationsPageQuery>[0],
  "sort"
>;

export type TableListDir = "forward" | "backward";

export interface TableServerOrder {
  readonly sortArgs: ConversationsSortArgs;
  readonly listDir: TableListDir;
}

export const TABLE_COLUMN_IDS = [
  "title",
  "status",
  "phase",
  "waitingOn",
  "people",
  "messages",
  "lastActivity",
  "decision",
] as const;

export type TableColumnId = (typeof TABLE_COLUMN_IDS)[number];

export interface TableSort {
  readonly id: TableColumnId;
  readonly desc: boolean;
}

export const DEFAULT_TABLE_SORT: TableSort = { id: "lastActivity", desc: true };

const TEXT_COLUMNS: ReadonlySet<TableColumnId> = new Set(["title", "status", "phase", "waitingOn"]);

const LAST_IN_ASCENDING = "￿";

const phaseIndex = Order.mapInput(Order.number, ({ card }: TableItem) =>
  LOOP_PHASES.indexOf(card.status.phase),
);

const text = (read: (item: TableItem) => string) =>
  Order.mapInput(Order.string, (item: TableItem) => read(item).toLocaleLowerCase());

const firstWaitingName = ({ card }: TableItem) =>
  pipe(
    Array.head(card.status.waitingOn),
    Option.map(({ shortName }) => shortName),
    Option.getOrElse(() => LAST_IN_ASCENDING),
  );

export const TABLE_ORDERS: Record<TableColumnId, Order.Order<TableItem>> = {
  title: text(({ card }) => card.title),
  status: Order.combine(
    phaseIndex,
    text(({ card }) => card.status.label ?? ""),
  ),
  phase: phaseIndex,
  waitingOn: text(firstWaitingName),
  people: Order.mapInput(Order.number, ({ card }: TableItem) => card.participants.length),
  messages: Order.mapInput(Order.number, ({ card }: TableItem) => card.messageCount),
  lastActivity: Order.mapInput(Order.number, ({ card }: TableItem) => card.lastMessageAt),
  decision: Order.mapInput(Order.boolean, ({ hasDecision }: TableItem) => hasDecision),
};

export const sortsDescendingFirst = (column: TableColumnId) => !TEXT_COLUMNS.has(column);

export const nextTableSort = (current: TableSort, id: TableColumnId): TableSort => ({
  id,
  desc: current.id === id ? !current.desc : sortsDescendingFirst(id),
});

const SERVER_SORTS: ReadonlyMap<TableColumnId, ConversationsSortArgs> = new Map([
  ["lastActivity", {}],
  ["title", { sort: "titleText" }],
]);

export const tableServerOrder = ({ id, desc }: TableSort) =>
  Option.map(
    Option.fromNullable(SERVER_SORTS.get(id)),
    (sortArgs): TableServerOrder => ({ sortArgs, listDir: desc ? "backward" : "forward" }),
  );

export const sortTableItems = (items: ReadonlyArray<TableItem>, { id, desc }: TableSort) =>
  Array.sort(items, desc ? Order.reverse(TABLE_ORDERS[id]) : TABLE_ORDERS[id]);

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
