import {
  clampSortPath,
  createUlid,
  decodeUlidTime,
  isUlid,
  withUlidTimestamp,
} from "@reintersect/database/ulid";
import { Array, Effect, Option, Order, pipe } from "effect";
import { CircleTimelineInvalidEventIdError } from "#circleTimeline/errors";

interface MintEventIdOptions {
  readonly createdAt: Date;
  readonly eventId: Option.Option<string>;
  readonly floor: ReadonlyArray<string | null>;
  readonly nowMs: number;
}

export const mintEventId = Effect.fn("circleTimeline.mintEventId")(function* ({
  createdAt,
  eventId,
  floor,
  nowMs,
}: MintEventIdOptions) {
  const requestedMs = createdAt.getTime();
  const originMs = Order.min(Order.number)(requestedMs, nowMs);

  const candidate = yield* Option.match(eventId, {
    onNone: () => Effect.succeed(createUlid(originMs)),
    onSome: (id) =>
      Effect.succeed(id).pipe(
        Effect.filterOrFail(
          (value) => isUlid(value) && decodeUlidTime(value) === requestedMs,
          () => new CircleTimelineInvalidEventIdError({ eventId: id }),
        ),
        Effect.map((value) => withUlidTimestamp(value, originMs)),
      ),
  });
  const lastSortPath = pipe(
    floor,
    Array.filterMap(Option.fromNullable),
    Array.match({ onEmpty: () => null, onNonEmpty: Array.max(Order.string) }),
  );
  const minted = clampSortPath({ candidate, lastSortPath, nowMs: originMs });

  return { eventId: minted, createdAt: new Date(decodeUlidTime(minted)) };
});
