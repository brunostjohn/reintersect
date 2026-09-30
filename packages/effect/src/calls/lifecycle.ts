import type { Call } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { AnotherCallLiveError } from "#errors/index";
import { AnalyticsService } from "#services/analytics/index";
import { writeCallEvent } from "./activity";
import { loadMemberSubject } from "./analytics";
import { lockCallForUpdate } from "./rows";
import { CallSideEffects, invalidateCallInvitePages } from "./sideEffects";

interface SwapPostLiveCallOptions {
  readonly call: Pick<Call, "id" | "postId">;
  readonly expected: string | null;
}

const swapPostLiveCall = Effect.fn("calls.swapPostLiveCall")(function* ({
  call,
  expected,
}: SwapPostLiveCallOptions) {
  const db = yield* PrismaService;

  const swapped = yield* db.teamMessageBoardPost.updateMany({
    where: { id: call.postId, liveCallId: expected },
    data: { liveCallId: call.id },
  });

  return swapped.count > 0;
});

const claimPostLiveCall = Effect.fn("calls.claimPostLiveCall")(function* (
  call: Pick<Call, "id" | "postId">,
) {
  const db = yield* PrismaService;

  if (yield* swapPostLiveCall({ call, expected: null })) return;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: call.postId },
    select: { liveCallId: true, liveCall: { select: { status: true } } },
  });
  const expected = post?.liveCallId ?? null;

  if (expected === call.id) return;

  const stale = post?.liveCall?.status !== "live";

  yield* Effect.annotateCurrentSpan({ "call.post_live_call_stale": stale });

  if (stale && (yield* swapPostLiveCall({ call, expected }))) return;

  return yield* new AnotherCallLiveError({ postId: call.postId, callId: expected ?? call.id });
});

export interface MarkCallLiveOptions {
  readonly callId: string;
  readonly actorMemberId: string;
  readonly nowMs: number;
}

export const markCallLive = Effect.fn("calls.markCallLive")(function* ({
  callId,
  actorMemberId,
  nowMs,
}: MarkCallLiveOptions) {
  const db = yield* PrismaService;
  const sideEffects = yield* CallSideEffects;
  const analytics = yield* AnalyticsService;

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "member.id": actorMemberId });

  const result = yield* db.$transaction(
    Effect.gen(function* () {
      const locked = yield* lockCallForUpdate(callId);

      if (locked.status !== "scheduled") return { claimed: false, call: locked };

      yield* claimPostLiveCall(locked);

      const startedAt = new Date(nowMs);
      const flipped = yield* db.call.updateMany({
        where: { id: callId, status: "scheduled" },
        data: { status: "live", startedAt, processingStatus: "pending" },
      });
      const call: Call = { ...locked, status: "live", startedAt, processingStatus: "pending" };

      yield* writeCallEvent({
        kind: "callStarted",
        callId,
        postId: call.postId,
        teamId: call.teamId,
        actorMemberId,
        atMs: nowMs,
      });

      return { claimed: flipped.count > 0, call };
    }),
  );

  if (!result.claimed) return result;

  const subject = yield* loadMemberSubject({
    memberId: actorMemberId,
    circleId: result.call.teamId,
  });

  yield* sideEffects.notifyStarted({ callId, actorMemberId });
  yield* sideEffects.scheduleCap({ callId, startedAtMs: nowMs });
  yield* sideEffects.scheduleListen({ callId });
  yield* invalidateCallInvitePages(callId);
  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: (resolved) =>
      analytics.forSubject(resolved).capture("call_started", {
        call_id: callId,
        post_id: result.call.postId,
        scheduled: result.call.scheduledFor !== null,
      }),
  });

  return result;
});
