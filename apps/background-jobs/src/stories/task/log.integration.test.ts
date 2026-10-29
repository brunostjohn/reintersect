import type { StoryTaskLogRow } from "#stories/task/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { recordStoryTaskCall, StoryTaskLogWriter, settleStoryTaskCall } from "#stories/task/log";

const TaskLogTestLayer = StoryTaskLogWriter.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const WRITER_ROW: StoryTaskLogRow = {
  organizationId: REINTERSECT_ORG_ID,
  storyId: null,
  task: "write",
  model: "openai/gpt-6.1-sol",
  promptVersion: "test-prompt",
  input: Option.none(),
  output: Option.none(),
  outcome: "accepted",
  problems: [],
  costUsd: 0.25,
  latencyMs: 1200,
};

const storedRow = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyTaskLog.findUniqueOrThrow({ where: { id }, select: { outcome: true, problems: true } }),
  );

describe("settleStoryTaskCall", () => {
  it.effect(
    "marks an accepted writer call unapplied once, keeping its earlier problems",
    () =>
      Effect.gen(function* () {
        const accepted = yield* recordStoryTaskCall({ row: WRITER_ROW, privacy: true });
        const repaired = yield* recordStoryTaskCall({
          row: { ...WRITER_ROW, outcome: "problems", problems: ["voice: 1"] },
          privacy: true,
        });

        yield* settleStoryTaskCall({
          id: accepted,
          outcome: "unapplied",
          problems: ["conflict: 1", "unsupported: 2"],
        });
        yield* settleStoryTaskCall({
          id: repaired,
          outcome: "unapplied",
          problems: ["rejected: 1"],
        });
        yield* settleStoryTaskCall({ id: accepted, outcome: "unapplied", problems: ["owned: 1"] });

        expect(yield* storedRow(accepted)).toStrictEqual({
          outcome: "unapplied",
          problems: ["conflict: 1", "unsupported: 2"],
        });
        expect(yield* storedRow(repaired)).toStrictEqual({
          outcome: "unapplied",
          problems: ["voice: 1", "rejected: 1"],
        });
      }).pipe(Effect.provide(TaskLogTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never writes problem text into a row, even when a caller passes some",
    () =>
      Effect.gen(function* () {
        const id = yield* recordStoryTaskCall({ row: WRITER_ROW, privacy: true });

        yield* settleStoryTaskCall({
          id,
          outcome: "unapplied",
          problems: ["conflict: 1", "The title moved to “Pricing secret”."],
        });

        expect(yield* storedRow(id)).toStrictEqual({
          outcome: "unapplied",
          problems: ["conflict: 1", "withheld: 1"],
        });
      }).pipe(Effect.provide(TaskLogTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
