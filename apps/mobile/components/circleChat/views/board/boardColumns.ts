import type { CircleChatStatusRow } from "@reintersect/zero";
import type { ConversationCard } from "@/components/chat/model/cardTypes";
import type { CardContext, CardSummarySource } from "@/components/chat/model/rowSources";
import type { ConversationPhase, StatusChip } from "@/components/chat/model/types";
import { LOOP_PHASES } from "@reintersect/effect/schema";
import { Array, Option, Order, pipe } from "effect";
import { conversationCard } from "@/components/chat/model/cardRows";

export type BoardPhase = Exclude<ConversationPhase, "quiet">;

export type BoardStatusSource = Pick<
  CircleChatStatusRow,
  "id" | "phase" | "label" | "state" | "position"
>;

export interface BoardSource extends CardSummarySource {
  readonly circleStatus?: BoardStatusSource | undefined;
}

export interface BoardItem {
  readonly card: ConversationCard;
  readonly hasDecision: boolean;
}

export interface BoardColumn {
  readonly key: string;
  readonly phase: BoardPhase;
  readonly statusId: string | null;
  readonly label: string | null;
  readonly items: ReadonlyArray<BoardItem>;
}

export interface BoardGroup {
  readonly phase: BoardPhase;
  readonly columns: ReadonlyArray<BoardColumn>;
  readonly count: number;
}

interface HeadingRow {
  readonly kind: "heading";
  readonly key: string;
  readonly column: BoardColumn;
}

interface CardRow {
  readonly kind: "card";
  readonly key: string;
  readonly column: BoardColumn;
  readonly item: BoardItem;
  readonly closesColumn: boolean;
}

export type PhaseRow = HeadingRow | CardRow;

export interface BoardMove {
  readonly postId: string;
  readonly phase: BoardPhase;
  readonly circleStatusId: string | null;
}

interface BoardGroupsOptions {
  readonly items: ReadonlyArray<BoardItem>;
  readonly statuses: ReadonlyArray<BoardStatusSource>;
}

interface BoardMoveOptions {
  readonly item: BoardItem;
  readonly from: string;
  readonly to: Pick<BoardColumn, "key" | "phase" | "statusId">;
}

export const BOARD_PHASES = Array.filter(
  LOOP_PHASES,
  (phase): phase is BoardPhase => phase !== "quiet",
);

const byPosition = Order.mapInput(Order.number, ({ position }: BoardStatusSource) => position);

const columnKey = (phase: BoardPhase, statusId: string | null) =>
  statusId === null ? phase : `${phase}:${statusId}`;

const isBoardPhase = (phase: ConversationPhase): phase is BoardPhase => phase !== "quiet";

export const boardItem = (row: BoardSource, context: CardContext): BoardItem => ({
  card: conversationCard(row, context),
  hasDecision: row.post?.currentDecisionId != null,
});

export const boardStatuses = (
  rows: ReadonlyArray<BoardSource>,
  statuses: ReadonlyArray<BoardStatusSource>,
) => [...statuses, ...Array.filterMap(rows, (row) => Option.fromNullable(row.circleStatus))];

const activeStatuses = (statuses: ReadonlyArray<BoardStatusSource>) =>
  pipe(
    statuses,
    Array.filter((status) => status.state === "active"),
    Array.dedupeWith((a, b) => a.id === b.id),
    Array.sort(byPosition),
  );

export const boardGroups = ({ items, statuses }: BoardGroupsOptions) => {
  const active = activeStatuses(statuses);
  const columnOf = ({ card }: BoardItem) => {
    const { phase, circleStatusId } = card.status;
    const pinned = Array.some(
      active,
      (status) => status.id === circleStatusId && status.phase === phase,
    );

    return isBoardPhase(phase) ? columnKey(phase, pinned ? circleStatusId : null) : phase;
  };
  const byColumn = Array.groupBy(items, columnOf);
  const column = (phase: BoardPhase, status: BoardStatusSource | null): BoardColumn => {
    const key = columnKey(phase, status?.id ?? null);

    return {
      key,
      phase,
      statusId: status?.id ?? null,
      label: status?.label ?? null,
      items: byColumn[key] ?? [],
    };
  };

  return Array.map(BOARD_PHASES, (phase): BoardGroup => {
    const columns = [
      column(phase, null),
      ...Array.filterMap(active, (status) =>
        status.phase === phase ? Option.some(column(phase, status)) : Option.none(),
      ),
    ];

    return {
      phase,
      columns,
      count: Array.reduce(columns, 0, (total, { items: inColumn }) => total + inColumn.length),
    };
  });
};

export const boardColumns = (groups: ReadonlyArray<BoardGroup>) =>
  Array.flatMap(groups, ({ columns }) => columns);

export const canDropOn = (item: BoardItem, column: Pick<BoardColumn, "phase">) =>
  column.phase !== "decided" || item.hasDecision;

export const boardMove = ({ item, from, to }: BoardMoveOptions): BoardMove | null => {
  if (from === to.key || !canDropOn(item, to)) return null;

  return { postId: item.card.postId, phase: to.phase, circleStatusId: to.statusId };
};

export type BoardTarget = Pick<BoardColumn, "key" | "phase" | "statusId" | "label">;

interface DropTargetsOptions<C extends BoardTarget> {
  readonly columns: ReadonlyArray<C>;
  readonly item: BoardItem;
  readonly from: string;
}

export const dropTargets = <C extends BoardTarget>({
  columns,
  item,
  from,
}: DropTargetsOptions<C>) =>
  Array.filter(columns, (column) => column.key !== from && canDropOn(item, column));

export const moveTargets = (groups: ReadonlyArray<BoardGroup>, item: BoardItem, from: string) =>
  dropTargets({ columns: boardColumns(groups), item, from });

export const findBoardItem = (groups: ReadonlyArray<BoardGroup>, postId: string) =>
  pipe(
    boardColumns(groups),
    Array.findFirst((column) =>
      Option.map(
        Array.findFirst(column.items, ({ card }) => card.postId === postId),
        (item) => ({ item, from: column.key }),
      ),
    ),
    Option.getOrNull,
  );

export const openingPhase = (groups: ReadonlyArray<BoardGroup>) =>
  pipe(
    Array.findFirst(groups, ({ count }) => count > 0),
    Option.map(({ phase }) => phase),
    Option.getOrElse((): BoardPhase => "discussing"),
  );

export const phaseRows = ({ columns }: BoardGroup) => {
  const tiered = columns.length > 1;

  return Array.flatMap(columns, (column): ReadonlyArray<PhaseRow> => {
    const cards = Array.map(
      column.items,
      (item, index): PhaseRow => ({
        kind: "card",
        key: item.card.postId,
        column,
        item,
        closesColumn: index === column.items.length - 1,
      }),
    );

    if (cards.length === 0 || !tiered) return cards;

    return [{ kind: "heading", key: `heading:${column.key}`, column }, ...cards];
  });
};

export const showsWaitingChip = ({ phase, waitingOn, waitingOnRoom, label }: StatusChip) =>
  phase === "waiting" && (waitingOn.length > 0 || (waitingOnRoom && label === null));
