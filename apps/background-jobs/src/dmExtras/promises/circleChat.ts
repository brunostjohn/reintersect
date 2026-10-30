import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Duration, Effect, Option, Schedule, Schema } from "effect";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { CIRCLE_CHAT_PROMISE_CURSOR_KEY, PROMISE_SCAN_BATCH } from "#dmExtras/constants";
import { tryRedis } from "#lib/notifications/redis";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { extractCircleBatch } from "./circleChatExtract.ts";

const FIRST_SCAN_LOOKBACK = Duration.minutes(10);

const PENDING_GRACE = Duration.seconds(30);

const ACTIVE_TEAM_LOOKBACK = Duration.hours(6);

const CURSOR_TTL = Duration.days(30);

const LANE_LOCK_PREFIX = "dm-extras:circle-chat-promises:";

const LANE_LOCK_RETRY = Schedule.spaced("150 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(80)),
);

const CursorSchema = Schema.Struct({ atMs: Schema.Number, id: Schema.String });

type ScanCursor = typeof CursorSchema.Type;

const teamCursorKey = (teamId: string) => `${CIRCLE_CHAT_PROMISE_CURSOR_KEY}:${teamId}`;

const readCursor = (key: string) =>
  tryRedis(async (redis) => redis.get(key)).pipe(
    Effect.map((stored) =>
      Option.flatMap(
        Option.fromNullable(stored),
        Schema.decodeUnknownOption(Schema.parseJson(CursorSchema)),
      ),
    ),
  );

const writeTeamCursor = Effect.fn("dmExtras.promises.writeCircleCursor")(function* (
  teamId: string,
  cursor: ScanCursor,
) {
  yield* tryRedis(async (redis) =>
    redis.set(teamCursorKey(teamId), JSON.stringify(cursor), "PX", Duration.toMillis(CURSOR_TTL)),
  );
});

const withLaneLock = <A, E, R>(teamId: string, effect: Effect.Effect<A, E, R>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const locked = yield* redis.synchronizedMutex(`${LANE_LOCK_PREFIX}${teamId}`).lock.pipe(
        Effect.retry({
          schedule: LANE_LOCK_RETRY,
          while: (error) => error._tag === "MutexLockAlreadyHeldError",
        }),
        Effect.as(true),
        Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
      );

      if (!locked) return Option.none<A>();

      return Option.some(yield* effect);
    }),
  );

const startingCursor = Effect.fn("dmExtras.promises.circleCursor")(function* (
  teamId: string,
  nowMs: number,
) {
  const stored = yield* readCursor(teamCursorKey(teamId));

  return Option.getOrElse(stored, () => ({
    atMs: nowMs - Duration.toMillis(FIRST_SCAN_LOOKBACK),
    id: "",
  }));
});

export interface RunCirclePromiseLaneOptions {
  readonly teamId: string;
  readonly nowMs: number;
  readonly requestKey: string;
}

const readCircleLane = Effect.fn("dmExtras.promises.circleLane.read")(function* ({
  teamId,
  nowMs,
  requestKey,
}: RunCirclePromiseLaneOptions) {
  const db = yield* PrismaService;

  const cursor = yield* startingCursor(teamId, nowMs);
  const at = new Date(cursor.atMs);
  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      teamId,
      team: { is: { kind: "chat" } },
      streamEntry: { isNot: null },
      saidAt: null,
      createdAt: { lte: new Date(nowMs) },
      OR: [{ createdAt: { gt: at } }, { createdAt: at, id: { gt: cursor.id } }],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: PROMISE_SCAN_BATCH,
    select: STRUCTURING_MESSAGE_SELECT,
  });
  const settledBefore = nowMs - Duration.toMillis(PENDING_GRACE);
  const ready = Array.takeWhile(
    rows,
    ({ filing, createdAt }) => filing !== "pending" || createdAt.getTime() <= settledBefore,
  );
  const last = Array.last(ready);

  if (Option.isNone(last)) return 0;

  const created = yield* extractCircleBatch({
    teamId,
    rows: Array.map(ready, toStructuringMessage),
    cursor: { at, id: cursor.id },
    requestKey: `${requestKey}-${last.value.id}`,
    nowMs,
    timing: "live",
  });

  yield* writeTeamCursor(teamId, { atMs: last.value.createdAt.getTime(), id: last.value.id });

  return created;
});

export const runCirclePromiseLane = Effect.fn("dmExtras.promises.circleLane")(function* (
  options: RunCirclePromiseLaneOptions,
) {
  const outcome = yield* withLaneLock(options.teamId, readCircleLane(options));

  if (Option.isNone(outcome)) {
    yield* Effect.logWarning("A circle's promise lane stayed busy; the sweep reads it next", {
      teamId: options.teamId,
    });
  }

  return Option.getOrElse(outcome, () => 0);
});

export const scanCircleChatPromises = Effect.fn("dmExtras.promises.scanCircleChat")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const active = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      teamId: { not: null },
      team: { is: { kind: "chat" } },
      streamEntry: { isNot: null },
      saidAt: null,
      createdAt: { gt: new Date(nowMs - Duration.toMillis(ACTIVE_TEAM_LOOKBACK)) },
    },
    distinct: ["teamId"],
    select: { teamId: true },
  });
  const counts = yield* Effect.forEach(
    Array.filterMap(active, ({ teamId }) => Option.fromNullable(teamId)),
    (teamId) => runCirclePromiseLane({ teamId, nowMs, requestKey: "circle-chat-promises" }),
  );

  return Array.reduce(counts, 0, (sum, count) => sum + count);
});
