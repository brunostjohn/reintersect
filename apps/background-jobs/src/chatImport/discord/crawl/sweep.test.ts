import type { ChatImportRow, ChatImportTrackStatus } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Ref } from "effect";
import { restartStalledDiscordHistory } from "#chatImport/discord/crawl/sweep";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { sweepTick } from "#chatImport/sweepTick";

const NOW = Date.parse("2026-10-03T12:00:00.000Z");
const TICK = sweepTick(NOW);
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), ChatImportSchedulingTest);

interface SeedOptions {
  readonly id: string;
  readonly messagesStatus: ChatImportTrackStatus;
  readonly updatedAt: Date;
  readonly source?: ChatImportRow["source"];
  readonly optionsConfirmedAt?: Date | null;
}

const seedImport = Effect.fn("test.seedDiscordHistorySweep")(function* ({
  source = "oauth",
  optionsConfirmedAt = minutesAgo(120),
  ...options
}: SeedOptions) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      ...options,
      organizationId: REINTERSECT_ORG_ID,
      provider: "discord",
      source,
      circlesConfirmedAt: minutesAgo(120),
      optionsConfirmedAt,
    },
  });
});

describe("restartStalledDiscordHistory", () => {
  it.effect("re-arms the history of confirmed bot imports that stopped moving", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport({
        id: "stalled-running",
        messagesStatus: "running",
        updatedAt: minutesAgo(45),
      });
      yield* seedImport({
        id: "stalled-queued",
        messagesStatus: "queued",
        updatedAt: minutesAgo(50),
      });
      yield* seedImport({ id: "moving", messagesStatus: "running", updatedAt: minutesAgo(5) });
      yield* seedImport({ id: "done", messagesStatus: "completed", updatedAt: minutesAgo(45) });
      yield* seedImport({
        id: "archive",
        messagesStatus: "running",
        source: "export",
        updatedAt: minutesAgo(45),
      });
      yield* seedImport({
        id: "unconfirmed",
        messagesStatus: "idle",
        optionsConfirmedAt: null,
        updatedAt: minutesAgo(45),
      });

      expect(yield* restartStalledDiscordHistory(TICK)).toBe(2);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "discordHistory", importId: "stalled-queued", restartKey: TICK.restartKey },
        { job: "discordHistory", importId: "stalled-running", restartKey: TICK.restartKey },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
