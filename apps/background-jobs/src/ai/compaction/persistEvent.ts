import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { updateConversationState } from "@reintersect/database/turnState";
import { buildSortPath, clampSortPath, createUlid } from "@reintersect/database/ulid";
import { Clock, Duration, Effect, Option, Schedule } from "effect";

export const COMPACTION_HEARTBEAT_INTERVAL = Duration.minutes(1);

export interface BeginCompactionEventOptions {
  readonly conversationId: string;
  readonly assistantMessageId?: string;
  readonly actorId?: string;
}

export interface PendingCompactionEvent {
  readonly systemEventId: string;
  readonly startedAtMs: number;
  readonly sortPath: string;
}

const appendSortPath = (conversationId: string, nowMs: number) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const lastEvent = yield* db.memberAgentConversationEvent.findFirst({
      where: { conversationId, parentId: null },
      orderBy: { sortPath: "desc" },
      select: { sortPath: true },
    });

    return Option.some(
      clampSortPath({
        candidate: createUlid(nowMs),
        lastSortPath: lastEvent?.sortPath ?? null,
        nowMs,
      }),
    );
  });

const beforePlaceholderSortPath = (
  conversationId: string,
  assistantMessageId: string,
  nowMs: number,
) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const placeholder = yield* db.memberAgentConversationEvent
      .findFirst({
        where: { conversationId, assistantMessageId },
        select: { sortPath: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(placeholder)) return yield* appendSortPath(conversationId, nowMs);

    return yield* db.memberAgentConversationEvent
      .findFirst({
        where: { conversationId, parentId: null, sortPath: { lt: placeholder.value.sortPath } },
        orderBy: { sortPath: "desc" },
        select: { sortPath: true },
      })
      .pipe(
        Effect.map(Option.fromNullable),
        Effect.map(Option.map((parent) => buildSortPath(parent.sortPath, createUlid(nowMs)))),
      );
  });

export const beginCompactionEvent = Effect.fn("ai.compaction.beginEvent")(function* ({
  conversationId,
  assistantMessageId,
  actorId,
}: BeginCompactionEventOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  const sortPath = yield* Option.match(Option.fromNullable(assistantMessageId), {
    onNone: () => appendSortPath(conversationId, now),
    onSome: (placeholderMessageId) =>
      beforePlaceholderSortPath(conversationId, placeholderMessageId, now),
  });

  return yield* Option.match(sortPath, {
    onNone: () => Effect.succeedNone,
    onSome: (path) =>
      db
        .$transaction(
          Effect.gen(function* () {
            const systemEvent = yield* db.memberAgentConversationSystemEvent.create({
              data: {
                conversationId,
                actorId,
                kind: COMPACTION_SYSTEM_EVENT_KIND,
                data: { status: "pending" },
              },
            });

            yield* db.memberAgentConversationEvent.create({
              data: {
                id: createUlid(now),
                conversationId,
                sortPath: path,
                systemEventId: systemEvent.id,
              },
            });

            yield* updateConversationState({
              conversationId,
              data: { eventCount: { increment: 1 } },
            });

            return {
              systemEventId: systemEvent.id,
              startedAtMs: now,
              sortPath: path,
            } satisfies PendingCompactionEvent;
          }),
        )
        .pipe(Effect.map(Option.some)),
  });
});

export interface CompleteCompactionEventOptions {
  readonly systemEventId: string;
  readonly startedAtMs: number;
  readonly summary: string;
  readonly tokensBefore: number;
}

export const completeCompactionEvent = Effect.fn("ai.compaction.completeEvent")(function* ({
  systemEventId,
  startedAtMs,
  summary,
  tokensBefore,
}: CompleteCompactionEventOptions) {
  const db = yield* PrismaService;

  const finishedAt = yield* Clock.currentTimeMillis;

  const completed = yield* db.memberAgentConversationSystemEvent.updateMany({
    where: { id: systemEventId, kind: COMPACTION_SYSTEM_EVENT_KIND },
    data: {
      data: { status: "done", summary, durationMs: finishedAt - startedAtMs, tokensBefore },
    },
  });

  return completed.count === 1;
});

export interface AbandonCompactionEventOptions {
  readonly conversationId: string;
  readonly systemEventId: string;
}

export const abandonCompactionEvent = Effect.fn("ai.compaction.abandonEvent")(function* ({
  conversationId,
  systemEventId,
}: AbandonCompactionEventOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      const removed = yield* db.memberAgentConversationEvent.deleteMany({
        where: { systemEventId },
      });
      yield* db.memberAgentConversationSystemEvent.deleteMany({ where: { id: systemEventId } });
      yield* updateConversationState({
        conversationId,
        data: { eventCount: { decrement: removed.count } },
      });
    }),
  );
});

const touchCompactionEvent = Effect.fn("ai.compaction.touchEvent")(function* (
  systemEventId: string,
) {
  const db = yield* PrismaService;

  const beatAt = yield* Clock.currentTimeMillis;

  yield* db.memberAgentConversationSystemEvent.updateMany({
    where: { id: systemEventId, kind: COMPACTION_SYSTEM_EVENT_KIND },
    data: { updatedAt: new Date(beatAt) },
  });
});

export const keepCompactionEventAlive = (systemEventId: string) =>
  touchCompactionEvent(systemEventId).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning("Failed to refresh the compaction heartbeat", error).pipe(
        Effect.annotateLogs({ systemEventId }),
      ),
    ),
    Effect.repeat(Schedule.spaced(COMPACTION_HEARTBEAT_INTERVAL)),
  );
