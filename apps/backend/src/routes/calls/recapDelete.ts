import type { Paid } from "#middleware/index";
import { HttpApiError } from "@effect/platform";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { canEndCall, loadCallForMember, lockCallForUpdate } from "@reintersect/effect/calls";
import { CallAccessDeniedError, CallRecapNotDeletableError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { Clock, Effect } from "effect";
import { StoryScheduler } from "#mutations/server/stories/scheduler";

const PURGE_CALL_RECAP_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 10_000 },
} as const;

interface EraseCallRecapOptions {
  readonly callId: string;
  readonly memberId: string;
  readonly now: Date;
}

const eraseCallRecap = Effect.fn("calls.recap.erase")(function* ({
  callId,
  memberId,
  now,
}: EraseCallRecapOptions) {
  const db = yield* PrismaService;

  const call = yield* lockCallForUpdate(callId);

  if (call.status !== "ended") return yield* new CallRecapNotDeletableError({ callId });

  const deletedAt = call.recapDeletedAt ?? now;

  yield* db.callTranscriptSegment.deleteMany({ where: { callId } });
  yield* db.callLiveItem.deleteMany({ where: { callId } });
  yield* db.callChatReaction.deleteMany({ where: { callId } });
  yield* db.callChatMessage.deleteMany({ where: { callId } });
  yield* db.callDebrief.deleteMany({ where: { callId } });
  yield* db.callInvite.updateMany({
    where: { callId },
    data: { recapTokenHash: null, recapExpiresAt: null },
  });
  yield* db.call.update({
    where: { id: callId },
    data: {
      summary: Prisma.DbNull,
      summaryPromptVersion: null,
      summaryTranscriptVersion: null,
      summaryModel: null,
      summaryAt: null,
      liveHeadline: null,
      liveHeadlineAt: null,
      processingStatus: "skipped",
      processingFailure: null,
      recapShareToken: null,
      recapSharedAt: null,
      recapSharedById: null,
      recapDeletedAt: deletedAt,
      recapDeletedById: call.recapDeletedById ?? memberId,
    },
  });

  return { deletedAt, first: call.recapDeletedAt === null };
});

export interface DeleteCallRecapOptions {
  readonly auth: Pick<Paid, "member" | "org" | "user">;
  readonly callId: string;
}

const purgeUnscheduled = (error: { readonly _tag: string }) =>
  Effect.logWarning("Could not schedule the purge of a deleted recap", { tag: error._tag }).pipe(
    Effect.zipRight(new HttpApiError.ServiceUnavailable()),
  );

export const deleteCallRecap = Effect.fn("calls.recap.delete")(
  function* ({ auth, callId }: DeleteCallRecapOptions) {
    const db = yield* PrismaService;
    const schedule = yield* BackgroundJobs;
    const analytics = yield* AnalyticsService;
    const stories = yield* StoryScheduler;

    const { call, teamRole } = yield* loadCallForMember({
      callId,
      memberId: auth.member.id,
      organizationId: auth.org.id,
    });

    yield* Effect.annotateCurrentSpan({ "call.id": callId });

    if (!canEndCall({ call, memberId: auth.member.id, teamRole })) {
      return yield* new CallAccessDeniedError({ callId, reason: "notAllowed" });
    }

    const now = new Date(yield* Clock.currentTimeMillis);
    const erased = yield* db.$transaction(
      eraseCallRecap({ callId, memberId: auth.member.id, now }),
    );

    yield* stories.requestEvidencePurge({
      organizationId: auth.org.id,
      refs: [{ kind: "call", id: callId }],
    });
    yield* schedule("purge-call-recap", { payload: { callId }, ...PURGE_CALL_RECAP_JOB_OPTIONS });
    yield* Effect.when(
      analytics
        .sessionFromAuth(auth, { circleId: call.teamId ?? undefined })
        .capture("call_recap_deleted", { call_id: callId }),
      () => erased.first,
    );
    yield* schedule("cancel-activity-requests", {
      payload: { requestIdentity: `call:${callId}:recap` },
      idempotencyKey: `cancel-call-recap:${callId}`,
      attempts: 3,
      backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
    });

    return { recapDeletedAt: erased.deletedAt.getTime() };
  },
  Effect.catchTags({ AddJobError: purgeUnscheduled, GetQueueError: purgeUnscheduled }),
);
