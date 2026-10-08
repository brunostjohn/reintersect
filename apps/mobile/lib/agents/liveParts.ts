import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { Array, Option, Order, pipe, Schema } from "effect";

type LivePart = AgentUIMessage["parts"][number];

export interface LiveAnchor {
  rawIndex: number;
  partIndex: number;
}

export interface LocatedPart {
  partIndex: number;
  part: LivePart;
}

export const StreamCursorPart = Schema.Struct({
  type: Schema.Literal("data-streamCursor"),
  data: Schema.Struct({
    messageId: Schema.String,
    step: Schema.NonNegativeInt,
    partIndex: Schema.NonNegativeInt,
  }),
});

export const appendLiveAnchor = (anchors: readonly LiveAnchor[], anchor: LiveAnchor) => [
  ...Array.filter(anchors, ({ rawIndex }) => rawIndex < anchor.rawIndex),
  anchor,
];

const offsetAt = (anchors: readonly LiveAnchor[], rawIndex: number) =>
  pipe(
    Array.findLast(anchors, (anchor) => anchor.rawIndex <= rawIndex),
    Option.orElse(() => Array.head(anchors)),
    Option.match({
      onNone: () => 0,
      onSome: (anchor) => anchor.partIndex - anchor.rawIndex,
    }),
  );

interface LocateLivePartsOptions {
  parts: readonly LivePart[];
  anchors: readonly LiveAnchor[];
}

export const locateLiveParts = ({ parts, anchors }: LocateLivePartsOptions) =>
  Array.filterMap(parts, (part, rawIndex) => {
    const partIndex = rawIndex + offsetAt(anchors, rawIndex);

    return partIndex < 0 ? Option.none() : Option.some<LocatedPart>({ partIndex, part });
  });

const byPartIndex = Order.mapInput(Order.number, ({ partIndex }: LocatedPart) => partIndex);

interface LiveTailOptions {
  located: readonly LocatedPart[];
  floor: number;
}

export const liveTail = ({ located, floor }: LiveTailOptions) => {
  const latest = new Map(
    Array.map(
      Array.filter(located, ({ partIndex }) => partIndex >= floor),
      (entry) => [entry.partIndex, entry] as const,
    ),
  );
  const sorted = Array.sort([...latest.values()], byPartIndex);

  return Option.match(Array.head(sorted), {
    onNone: () => [],
    onSome: (first) =>
      Array.takeWhile(sorted, ({ partIndex }, index) => partIndex === first.partIndex + index),
  });
};
