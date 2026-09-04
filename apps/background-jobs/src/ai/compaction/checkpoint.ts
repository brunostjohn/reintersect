import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { CompactionSystemEventDataSchema } from "@reintersect/effect/schema";
import { Array, Effect, Option, pipe, Schema } from "effect";

export interface DeleteStalePendingCompactionsOptions {
  readonly except?: string;
}

export const deleteStalePendingCompactions = Effect.fn("ai.compaction.deleteStalePending")(
  function* (conversationId: string, { except }: DeleteStalePendingCompactionsOptions = {}) {
    const db = yield* PrismaService;

    const compactions = yield* db.memberAgentConversationSystemEvent.findMany({
      where: {
        conversationId,
        kind: COMPACTION_SYSTEM_EVENT_KIND,
        ...(except !== undefined && { id: { not: except } }),
      },
      select: { id: true, data: true },
    });

    const pendingIds = pipe(
      compactions,
      Array.filterMap((event) =>
        pipe(
          Schema.decodeUnknownOption(CompactionSystemEventDataSchema)(event.data),
          Option.filter((data) => data.status === "pending"),
          Option.map(() => event.id),
        ),
      ),
    );

    if (Array.isEmptyArray(pendingIds)) return;

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.memberAgentConversationEvent.deleteMany({
          where: { conversationId, systemEventId: { in: pendingIds } },
        });
        yield* db.memberAgentConversationSystemEvent.deleteMany({
          where: { id: { in: pendingIds } },
        });
      }),
    );
  },
);

export interface LatestCompactionCheckpointOptions {
  readonly before?: string;
}

export const latestCompactionCheckpoint = Effect.fn("ai.compaction.latestCheckpoint")(function* (
  conversationId: string,
  { before }: LatestCompactionCheckpointOptions = {},
) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationEvent
    .findFirst({
      where: {
        conversationId,
        systemEvent: { kind: COMPACTION_SYSTEM_EVENT_KIND },
        ...(before !== undefined && { sortPath: { lt: before } }),
      },
      orderBy: [{ sortPath: "desc" }, { id: "desc" }],
      select: { sortPath: true },
    })
    .pipe(Effect.map(Option.fromNullable));
});
