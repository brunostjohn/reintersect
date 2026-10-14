import type { ChatRow } from "$lib/components/circleChat/types";
import type { StreamMarkItem } from "./chatGrouping";
import { Array, Option, pipe } from "effect";
import { DIVIDER_HEIGHT_PX } from "$lib/components/circleChat/primitives/divider";
import { resumesConversation } from "./chatGrouping";

export type ChatStructure = "labels" | "quiet" | "inline" | "rail";

export const CHAT_STRUCTURES: ReadonlyArray<ChatStructure> = ["inline", "labels", "quiet", "rail"];

export const RAIL_LANES_MAX = 3;

export interface RailLine {
  readonly lane: number;
  readonly conversationId: string;
}

export interface RailStop extends RailLine {
  readonly starts: boolean;
  readonly ends: boolean;
}

export interface RowRail {
  readonly stop: RailStop | null;
  readonly through: ReadonlyArray<RailLine>;
}

export const NO_RAIL: RowRail = { stop: null, through: [] };

interface Segment {
  readonly conversationId: string;
  readonly start: number;
  readonly end: number;
  readonly lastAt: number;
}

interface LanedSegment extends Segment {
  readonly lane: number;
}

const IDLE_LANES: ReadonlyArray<number> = Array.replicate(-1, RAIL_LANES_MAX);

const continues = (segment: Segment, item: StreamMarkItem) =>
  !(item.startsConversation || resumesConversation(segment.lastAt, item.createdAt));

const segmentsOf = (items: ReadonlyArray<StreamMarkItem>) =>
  Array.reduce(items, Array.empty<Segment>(), (segments, item, index) => {
    const { conversationId } = item;
    if (conversationId === null) return segments;

    return pipe(
      Array.findLastIndex(segments, (segment) => segment.conversationId === conversationId),
      Option.flatMap((at) => Option.map(Array.get(segments, at), (segment) => ({ at, segment }))),
      Option.filter(({ segment }) => continues(segment, item)),
      Option.match({
        onNone: () =>
          Array.append(segments, {
            conversationId,
            start: index,
            end: index,
            lastAt: item.createdAt,
          }),
        onSome: ({ at, segment }) =>
          Array.replace(segments, at, { ...segment, end: index, lastAt: item.createdAt }),
      }),
    );
  });

const withLanes = (segments: ReadonlyArray<Segment>) =>
  Array.getSomes(
    Array.mapAccum(segments, IDLE_LANES, (busyUntil, segment) =>
      Option.match(
        Array.findFirstIndex(busyUntil, (end) => end < segment.start),
        {
          onNone: () => [busyUntil, Option.none<LanedSegment>()] as const,
          onSome: (lane) =>
            [
              Array.replace(busyUntil, lane, segment.end),
              Option.some<LanedSegment>({ ...segment, lane }),
            ] as const,
        },
      ),
    )[1],
  );

const railAt = (segments: ReadonlyArray<LanedSegment>, item: StreamMarkItem, index: number) => {
  const covering = Array.filter(
    segments,
    (segment) => segment.start <= index && index <= segment.end,
  );
  const own = Array.findFirst(
    covering,
    (segment) => segment.conversationId === item.conversationId,
  );

  return {
    stop: Option.match(own, {
      onNone: () => null,
      onSome: ({ lane, conversationId, start, end }) => ({
        lane,
        conversationId,
        starts: start === index,
        ends: end === index,
      }),
    }),
    through: Array.filterMap(covering, ({ lane, conversationId }) =>
      conversationId === item.conversationId
        ? Option.none()
        : Option.some({ lane, conversationId }),
    ),
  };
};

export const conversationRails = (items: ReadonlyArray<StreamMarkItem>) => {
  const segments = withLanes(segmentsOf(items));

  return new Map<string, RowRail>(
    Array.map(items, (item, index) => [item.key, railAt(segments, item, index)] as const),
  );
};

const DIVIDER_HEAD_PX = 26;
const MESSAGE_HEAD_PX = 18;
const GROUPED_HEAD_PX = 12;
const RECORD_HEAD_PX = 22;
const REPLY_LINE_PX = 20;

interface RailHeadOptions {
  readonly dividers: number;
  readonly labelled: boolean;
  readonly kind: ChatRow["kind"];
  readonly grouped: boolean;
  readonly replying: boolean;
}

const rowHead = ({ kind, grouped, replying }: RailHeadOptions) => {
  if (kind !== "message") return RECORD_HEAD_PX;
  if (grouped) return GROUPED_HEAD_PX;

  return MESSAGE_HEAD_PX + (replying ? REPLY_LINE_PX : 0);
};

export const railHead = (options: RailHeadOptions) =>
  options.dividers * DIVIDER_HEIGHT_PX + (options.labelled ? DIVIDER_HEAD_PX : rowHead(options));
