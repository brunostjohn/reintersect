import type { getCircleChatConversationsPageQuery } from "@reintersect/zero";
import type { ListDir } from "@reintersect/zero-virtual-list";
import type { SortingState } from "@tanstack/table-core";
import type { TableItem } from "./tableRows";
import { LOOP_PHASES } from "@reintersect/effect/schema";
import { Array, Option, Order, pipe } from "effect";

type ConversationsSortArgs = Pick<
  Parameters<typeof getCircleChatConversationsPageQuery>[0],
  "sort"
>;

export interface TableServerOrder {
  readonly sortArgs: ConversationsSortArgs;
  readonly listDir: ListDir;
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

export const DEFAULT_TABLE_SORT: SortingState = [{ id: "lastActivity", desc: true }];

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

const SERVER_SORTS = new Map<string, ConversationsSortArgs>([
  ["lastActivity", {}],
  ["title", { sort: "titleText" }],
]);

export const tableServerOrder = (sorting: SortingState) =>
  Option.match(Array.head(sorting), {
    onNone: (): Option.Option<TableServerOrder> =>
      Option.some({ sortArgs: {}, listDir: "backward" }),
    onSome: ({ id, desc }) =>
      Option.map(
        Option.fromNullable(SERVER_SORTS.get(id)),
        (sortArgs): TableServerOrder => ({ sortArgs, listDir: desc ? "backward" : "forward" }),
      ),
  });
