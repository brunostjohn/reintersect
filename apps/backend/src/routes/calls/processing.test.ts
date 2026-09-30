import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { CallRoutesTestLayer, CallsConfigProvider, FABIA_AUTH, seedCall } from "./callTestFixtures";
import { retryCallProcessing } from "./processing";

const failProcessing = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.call.update({
      where: { id: callId },
      data: { processingStatus: "failed", processingFailure: "summary" },
    }),
  );

describe("retryCallProcessing", () => {
  it.effect(
    "starts each retry under a new processing attempt so its job ids are fresh",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const callId = createId();

        yield* seedCall({ callId, status: "ended", startedAt: new Date(0) });
        yield* failProcessing(callId);
        yield* retryCallProcessing({ callId, auth: FABIA_AUTH });

        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          processingStatus: "transcribing",
          processingFailure: null,
          processingAttempt: 1,
        });

        yield* failProcessing(callId);
        yield* retryCallProcessing({ callId, auth: FABIA_AUTH });

        const finalizations = (yield* jobs.getScheduledJobs).filter(
          ({ jobId }) => jobId === "finalize-call",
        );

        expect(finalizations.map(({ idempotencyKey }) => idempotencyKey)).toEqual([
          `finalize:${callId}:0:1`,
          `finalize:${callId}:0:2`,
        ]);
        expect(finalizations[0]?.payload).toEqual({ callId, attempt: 0 });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "refreshes a shared public recap when a retry restarts processing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const callId = createId();

        yield* seedCall({ callId, status: "ended", startedAt: new Date(0) });
        yield* db.call.update({ where: { id: callId }, data: { recapShareToken: "S".repeat(43) } });
        yield* failProcessing(callId);
        yield* retryCallProcessing({ callId, auth: FABIA_AUTH });

        expect(yield* jobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "revalidate-public-recaps",
            payload: { callIds: [callId] },
          }),
        );
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "refreshes a guest recap link too even when the call has no share link",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const callId = createId();

        yield* seedCall({ callId, status: "ended", startedAt: new Date(0) });
        yield* db.callInvite.create({
          data: {
            callId,
            email: `guest-${callId}@example.com`,
            invitedById: BRUNO_MEMBER_ID,
            recapTokenHash: createId(),
          },
        });
        yield* failProcessing(callId);
        yield* retryCallProcessing({ callId, auth: FABIA_AUTH });

        expect(yield* jobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "revalidate-public-recaps",
            payload: { callIds: [callId] },
          }),
        );
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "refuses a call whose processing has not failed",
    Effect.fn(
      function* () {
        const callId = createId();

        yield* seedCall({ callId, status: "ended", startedAt: new Date(0) });

        const error = yield* retryCallProcessing({ callId, auth: FABIA_AUTH }).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: "CallProcessingNotRetryableError", callId });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );
});
