import type { CirclePass } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, type Schema as EffectSchema, Option, TestClock } from "effect";
import { vi } from "vitest";
import { writePlacementLogRows } from "#circleChat/place/log";
import { shadowRows } from "#circleChat/place/logRows";
import { STRUCTURING_TIER_TWO_MODEL } from "#circleChat/route/config";
import { readQuietWindow } from "#lib/jobs/quietWindow";
import { batchRequestKey, runBatchJob } from "./batch.ts";
import {
  advanceWindowsNow,
  StructuringTestLayer,
  scheduledJobs,
  send,
  TEAM_ID,
  withConfig,
  withFlagOn,
} from "./testFixtures.ts";
import { BATCH_JOB, batchWindowKey } from "./windows.ts";

interface MockGenerateOptions<A, I, R> {
  readonly schema: EffectSchema.Schema<A, I, R>;
}

const model = vi.hoisted(() => ({ calls: 0 }));

vi.mock("#ai", async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  const { Effect: EffectRuntime, Schema } = await import("effect");

  return {
    ...original,
    generateObject: <A, I, R>({ schema }: MockGenerateOptions<A, I, R>) => {
      model.calls += 1;

      return Schema.decodeUnknown(schema)({
        assignments: [
          {
            message: "M1",
            conversation: "smalltalk",
            confidence: 0.8,
            promise: "none",
            promiseConfidence: 0.9,
          },
        ],
        newConversations: [],
      }).pipe(EffectRuntime.map((value) => ({ value, usage: {}, costUsd: 0.002 })));
    },
  };
});

const escalatedMessage = Effect.gen(function* () {
  const messageId = yield* send({ text: "has anyone looked at the onboarding numbers?" });

  yield* writePlacementLogRows(
    shadowRows(
      {
        teamId: TEAM_ID,
        requestKey: "structure-chat-place-earlier",
        pass: "place",
        cards: [],
        targets: [{ messageId, filing: "pending" }],
      },
      { _tag: "Failed", pipeline: "cascade" },
    ),
  );

  return messageId;
});

const dueBatchJob = Effect.gen(function* () {
  yield* advanceWindowsNow;

  const jobs = yield* scheduledJobs(BATCH_JOB);
  const job = yield* Effect.fromNullable(jobs[0]);
  const payload = job.payload as CirclePass;

  yield* TestClock.adjust(Duration.seconds(20));

  return payload;
});

const batchRows = (messageId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.messagePlacementLog.findMany({
      where: { messageId, pass: "batch" },
      select: {
        requestKey: true,
        role: true,
        pipeline: true,
        tier: true,
        model: true,
        chosen: true,
        outcome: true,
        fallbackReason: true,
        costUsd: true,
      },
    }),
  );

describe("structure-chat-batch", () => {
  it.effect(
    "runs tier 2 on the cascade's escalations and logs shadow rows with their cost",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        model.calls = 0;

        const messageId = yield* escalatedMessage;
        const payload = yield* dueBatchJob;

        expect(payload).toEqual({
          teamId: TEAM_ID,
          deadlineAt: 20_000,
          restartKey: null,
          more: 0,
          wait: 0,
        });

        yield* runBatchJob(payload);

        expect(yield* batchRows(messageId)).toEqual([
          {
            requestKey: batchRequestKey(payload),
            role: "shadow",
            pipeline: "cascade",
            tier: 2,
            model: STRUCTURING_TIER_TWO_MODEL,
            chosen: "smalltalk",
            outcome: "logged",
            fallbackReason: null,
            costUsd: 0.002,
          },
        ]);
        expect(model.calls).toBe(1);
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: messageId },
            select: { filing: true },
          }),
        ).toEqual({ filing: "pending" });
        expect(Option.isNone(yield* readQuietWindow(batchWindowKey(TEAM_ID)))).toBe(true);

        yield* runBatchJob(payload);

        expect(yield* batchRows(messageId)).toHaveLength(1);
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "logs tier 2 as unavailable while its provider has no model",
    () =>
      Effect.gen(function* () {
        model.calls = 0;

        const messageId = yield* escalatedMessage;
        const payload = yield* dueBatchJob;

        yield* runBatchJob(payload);

        expect(yield* batchRows(messageId)).toEqual([
          expect.objectContaining({ pipeline: "cascade", outcome: "unavailable", tier: null }),
        ]);
        expect(model.calls).toBe(0);
      }).pipe(
        withFlagOn,
        withConfig([["AI_STRUCTURING_TIER2_PROVIDER", "reintersect-ml"]]),
        Effect.provide(StructuringTestLayer),
      ),
    { timeout: 60_000 },
  );
});
