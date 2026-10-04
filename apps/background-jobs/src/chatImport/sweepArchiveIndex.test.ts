import type { ChatImportRow } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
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
  readonly followUpsScheduledAt?: Date;
  readonly index?: ArchiveIndexState;
}

const seedImport = Effect.fn("test.seedArchiveIndexImport")(function* ({
  id,
  status,
  followUpsScheduledAt,
  index,
}: SeedImportOptions) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id,
      status,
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
});
