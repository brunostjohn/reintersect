import type { BoardColumn, BoardItem } from "./boardColumns";
import { Array, Option, Order, pipe } from "effect";
import { canDropOn } from "./boardColumns";

export const DRAG_START_PX = 4;

export const EDGE_ZONE_PX = 48;

export const EDGE_STEP_MAX_PX = 14;

export type BoardDragPhase = "dragging" | "settling";

export interface BoardDrag {
  readonly postId: string;
  readonly from: string;
  readonly over: string | null;
  readonly height: number;
  readonly phase: BoardDragPhase;
}

export type BoardDropState = "idle" | "target" | "blocked";

export interface LaneEntry {
  readonly item: BoardItem;
  readonly lifted: boolean;
}

export interface CarriedCard {
  readonly postId: string;
  readonly height: number;
}

export interface DragPoint {
  readonly x: number;
  readonly y: number;
}

export interface DragBounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface LaneBox {
  readonly key: string;
  readonly left: number;
  readonly right: number;
}

type LaneTarget = Pick<BoardColumn, "key" | "phase">;

interface DropStateOptions {
  readonly drag: BoardDrag | null;
  readonly item: BoardItem | null;
  readonly column: LaneTarget;
}

interface SlotLaneOptions {
  readonly drag: BoardDrag;
  readonly item: BoardItem;
  readonly columns: ReadonlyArray<LaneTarget>;
}

interface LaneEntriesOptions {
  readonly column: BoardColumn;
  readonly drag: BoardDrag | null;
  readonly item: BoardItem | null;
  readonly slotLane: string | null;
}

interface NearestLaneOptions {
  readonly lanes: ReadonlyArray<LaneBox>;
  readonly bounds: DragBounds;
  readonly point: DragPoint;
}

const byDistance = Order.mapInput(Order.number, ({ distance }: { distance: number }) => distance);

const restingLanes = new WeakMap<ReadonlyArray<BoardItem>, ReadonlyArray<LaneEntry>>();

const resting = (items: ReadonlyArray<BoardItem>) =>
  Array.map(items, (entry): LaneEntry => ({ item: entry, lifted: false }));

const restingLane = (items: ReadonlyArray<BoardItem>) => {
  const cached = restingLanes.get(items);

  if (cached !== undefined) return cached;

  const entries = resting(items);

  restingLanes.set(items, entries);

  return entries;
};

export const dragOver = (drag: BoardDrag | null, over: string | null) =>
  drag === null || drag.over === over ? drag : { ...drag, over };

export const laneDropState = ({ drag, item, column }: DropStateOptions): BoardDropState => {
  if (drag === null || item === null || drag.phase !== "dragging") return "idle";
  if (drag.over !== column.key || drag.from === column.key) return "idle";

  return canDropOn(item, column) ? "target" : "blocked";
};

export const slotLane = ({ drag, item, columns }: SlotLaneOptions) =>
  pipe(
    Array.findFirst(columns, ({ key }) => key === drag.over),
    Option.filter((column) => canDropOn(item, column)),
    Option.match({ onNone: () => drag.from, onSome: ({ key }) => key }),
  );

const sortsBefore =
  (dragged: BoardItem) =>
  ({ card }: BoardItem) =>
    card.lastMessageAt > dragged.card.lastMessageAt ||
    (card.lastMessageAt === dragged.card.lastMessageAt && card.postId < dragged.card.postId);

export const slotIndex = (items: ReadonlyArray<BoardItem>, dragged: BoardItem) =>
  Array.reduce(items, 0, (index, item) => (sortsBefore(dragged)(item) ? index + 1 : index));

export const laneEntries = ({
  column,
  drag,
  item,
  slotLane: lane,
}: LaneEntriesOptions): ReadonlyArray<LaneEntry> => {
  if (drag === null || item === null) return restingLane(column.items);

  const holds = Array.some(column.items, ({ card }) => card.postId === drag.postId);

  if (column.key !== lane && !holds) return restingLane(column.items);

  const others = Array.filter(column.items, ({ card }) => card.postId !== drag.postId);

  if (column.key !== lane) return resting(others);

  const at = slotIndex(others, item);

  return [...resting(others.slice(0, at)), { item, lifted: true }, ...resting(others.slice(at))];
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const nearestLane = ({ lanes, bounds, point }: NearestLaneOptions) => {
  const outside =
    point.x < bounds.left - EDGE_ZONE_PX ||
    point.x > bounds.right + EDGE_ZONE_PX ||
    point.y < bounds.top - EDGE_ZONE_PX ||
    point.y > bounds.bottom + EDGE_ZONE_PX;

  if (outside) return null;

  const x = clamp(point.x, bounds.left, bounds.right);

  return pipe(
    lanes,
    Array.filterMap((lane) => {
      const left = Math.max(lane.left, bounds.left);
      const right = Math.min(lane.right, bounds.right);

      if (right <= left) return Option.none();

      return Option.some({ key: lane.key, distance: Math.max(0, left - x, x - right) });
    }),
    Array.sort(byDistance),
    Array.head,
    Option.map(({ key }) => key),
    Option.getOrNull,
  );
};

const stepFor = (distance: number) =>
  Math.ceil(EDGE_STEP_MAX_PX * (1 - clamp(distance, 0, EDGE_ZONE_PX) / EDGE_ZONE_PX));

export const edgeStep = (start: number, end: number, at: number) => {
  if (at - start < EDGE_ZONE_PX) return -stepFor(at - start);
  if (end - at < EDGE_ZONE_PX) return stepFor(end - at);

  return 0;
};
