import type { ChatImportRow } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option, Ref } from "effect";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { restartStalledArchiveIndexes } from "#chatImport/sweepArchiveIndex";
import { sweepTick } from "#chatImport/sweepTick";

const NOW = Date.parse("2026-09-24T12:00:00.000Z");
const TICK = sweepTick(NOW);
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), ChatImportSchedulingTest);

interface ArchiveIndexState {
  readonly afterCreatedAt?: Date;
  readonly afterId?: string;
  readonly progressAt?: Date;
  readonly completedAt?: Date;
}

interface SeedImportOptions {
  readonly id: string;
  readonly status?: ChatImportRow["status"];
  readonly historyMode?: ChatImportRow["historyMode"];
  readonly followUpsScheduledAt?: Date;
  readonly index?: ArchiveIndexState;
}

const seedImport = Effect.fn("test.seedArchiveIndexImport")(function* ({
  id,
  status,
  historyMode,
  followUpsScheduledAt,
  index,
}: SeedImportOptions) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id,
      status,
      historyMode,
      followUpsScheduledAt,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      messagesStatus: "completed",
      ...Option.match(Option.fromNullable(index), {
        onNone: () => ({}),
        onSome: ({ afterCreatedAt, afterId, progressAt, completedAt }) => ({
          private: {
            create: {
              tokenEnvelope: "sealed",
              archiveIndexAfterCreatedAt: afterCreatedAt,
              archiveIndexAfterId: afterId,
              archiveIndexProgressAt: progressAt,
              archiveIndexCompletedAt: completedAt,
            },
          },
        }),
      }),
    },
  });
});

interface SeedChatCircleOptions {
  readonly importId: string;
  readonly promotionCompletedAt?: Date;
}

const seedChatCircle = Effect.fn("test.seedArchiveIndexChatCircle")(function* ({
  importId,
  promotionCompletedAt,
}: SeedChatCircleOptions) {
  const db = yield* PrismaService;

  yield* db.chatImportGroup.create({
    data: {
      importId,
      name: "Engineering",
      emoji: "🛠️",
      position: 0,
      confirmed: true,
      teamId: BRUNO_TEAM_ID,
      kind: "chat",
      promotionCompletedAt,
    },
  });
  yield* db.chatArchiveMessage.create({
    data: {
      id: `${importId}-message`,
      organizationId: REINTERSECT_ORG_ID,
      importId,
      provider: "slack",
      teamId: BRUNO_TEAM_ID,
      sourceChannelId: "C_ENG",
      sourceChannelName: "eng",
      sourceMessageId: "1785578400.000100",
      kind: "message",
      plainText: "The deploy is waiting on the migration",
      createdAt: new Date("2026-08-01T10:00:00.000Z"),
    },
  });
});

describe("restartStalledArchiveIndexes", () => {
  it.effect("restarts stalled archive indexing from the saved cursor, oldest first", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      const savedAt = new Date("2026-09-01T10:00:00.000Z");

      yield* seedImport({ id: "never-started", followUpsScheduledAt: minutesAgo(45) });
      yield* seedImport({
        id: "stalled-mid-chain",
        status: "completed",
        followUpsScheduledAt: minutesAgo(300),
        index: { afterCreatedAt: savedAt, afterId: "sam_0249", progressAt: minutesAgo(40) },
      });
      yield* seedImport({
        id: "private-row-only",
        followUpsScheduledAt: minutesAgo(50),
        index: {},
      });
      yield* seedImport({
        id: "progressing",
        followUpsScheduledAt: minutesAgo(300),
        index: { afterCreatedAt: savedAt, afterId: "sam_0499", progressAt: minutesAgo(5) },
      });
      yield* seedImport({
        id: "indexed",
        followUpsScheduledAt: minutesAgo(300),
        index: { progressAt: minutesAgo(200), completedAt: minutesAgo(200) },
      });
      yield* seedImport({ id: "just-scheduled", followUpsScheduledAt: minutesAgo(5) });
      yield* seedImport({ id: "messages-pending" });
      yield* seedImport({
        id: "given-up",
        followUpsScheduledAt: minutesAgo(4000),
        index: { afterCreatedAt: savedAt, afterId: "sam_0249", progressAt: minutesAgo(3000) },
      });
      yield* seedImport({
        id: "cancelled",
        status: "cancelled",
        followUpsScheduledAt: minutesAgo(90),
      });

      expect(yield* restartStalledArchiveIndexes(TICK)).toBe(3);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "indexArchive", importId: "private-row-only", restartKey: TICK.restartKey },
        { job: "indexArchive", importId: "never-started", restartKey: TICK.restartKey },
        {
          job: "indexArchive",
          importId: "stalled-mid-chain",
          restartKey: TICK.restartKey,
          afterCreatedAt: savedAt.toISOString(),
          afterId: "sam_0249",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "leaves a chat import alone until every chat circle is materialized, then times it from there",
    () =>
      Effect.gen(function* () {
        const recorder = yield* ChatImportSchedulingRecorder;

        yield* seedImport({
          id: "chat-materializing",
          historyMode: "chat",
          followUpsScheduledAt: minutesAgo(300),
        });
        yield* seedChatCircle({ importId: "chat-materializing" });
        yield* seedImport({
          id: "chat-just-materialized",
          historyMode: "chat",
          followUpsScheduledAt: minutesAgo(300),
        });
        yield* seedChatCircle({
          importId: "chat-just-materialized",
          promotionCompletedAt: minutesAgo(5),
        });
        yield* seedImport({
          id: "chat-materialized",
          historyMode: "chat",
          followUpsScheduledAt: minutesAgo(300),
        });
        yield* seedChatCircle({
          importId: "chat-materialized",
          promotionCompletedAt: minutesAgo(45),
        });
        yield* seedImport({ id: "archive-stalled", followUpsScheduledAt: minutesAgo(60) });

        expect(yield* restartStalledArchiveIndexes(TICK)).toBe(2);
        expect(yield* Ref.get(recorder)).toEqual([
          { job: "indexArchive", importId: "archive-stalled", restartKey: TICK.restartKey },
          { job: "indexArchive", importId: "chat-materialized", restartKey: TICK.restartKey },
        ]);
      }).pipe(Effect.provide(testLayer)),
  );
});
