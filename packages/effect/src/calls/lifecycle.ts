import type { Call } from "@reintersect/database/generatedClient";
import type { CallActor } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { AnotherCallLiveError } from "#errors/index";
import { AnalyticsService } from "#services/analytics/index";
import { SpeakerDiarization } from "#services/voice/index";
import { writeCallEvent } from "./activity";
import { loadMemberSubject } from "./analytics";
import { lockCallForUpdate } from "./rows";
import { circleScopeOf } from "./scope";
import { CallSideEffects, invalidateCallInvitePages } from "./sideEffects";

interface PostLiveCall {
  readonly id: string;
  readonly postId: string;
}

interface SwapPostLiveCallOptions {
  readonly call: PostLiveCall;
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

const claimPostLiveCall = Effect.fn("calls.claimPostLiveCall")(function* (call: PostLiveCall) {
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

const warmVoiceService = Effect.serviceOption(SpeakerDiarization).pipe(
  Effect.flatMap(
    Option.match({
      onNone: () => Effect.void,
      onSome: (diarization) => Effect.asVoid(Effect.forkDaemon(diarization.warm)),
    }),
  ),
);

export interface MarkCallLiveOptions {
  readonly callId: string;
  readonly starter: CallActor;
  readonly nowMs: number;
}

export const markCallLive = Effect.fn("calls.markCallLive")(function* ({
  callId,
  starter,
  nowMs,
}: MarkCallLiveOptions) {
  const db = yield* PrismaService;
  const sideEffects = yield* CallSideEffects;
  const analytics = yield* AnalyticsService;

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.starter_kind": starter.kind });

  const result = yield* db.$transaction(
    Effect.gen(function* () {
      const locked = yield* lockCallForUpdate(callId);

      if (locked.status !== "scheduled") return { claimed: false, call: locked };

      const circle = circleScopeOf(locked);

      yield* Effect.transposeMapOption(circle, ({ postId }) =>
        claimPostLiveCall({ id: callId, postId }),
      );

      const startedAt = new Date(nowMs);
      const flipped = yield* db.call.updateMany({
        where: { id: callId, status: "scheduled" },
        data: { status: "live", startedAt, processingStatus: "pending" },
      });
      const call: Call = { ...locked, status: "live", startedAt, processingStatus: "pending" };

      yield* Effect.transposeMapOption(circle, ({ postId, teamId }) =>
        writeCallEvent({
          kind: "callStarted",
          callId,
          postId,
          teamId,
          actor: Option.some(starter),
          atMs: nowMs,
        }),
      );

      return { claimed: flipped.count > 0, call };
    }),
  );

  if (!result.claimed) return result;

  const subject = yield* loadMemberSubject({
    memberId: starter.kind === "member" ? starter.memberId : result.call.createdById,
    circleId: result.call.teamId,
  });

  const circle = circleScopeOf(result.call);
  const announced =
    result.call.origin !== "room" && (Option.isSome(circle) || result.call.scheduledFor !== null);

  yield* warmVoiceService;
  yield* sideEffects.notifyStarted({ callId, starter }).pipe(Effect.when(() => announced));
  yield* sideEffects.scheduleCap({ callId, startedAtMs: nowMs });
  yield* sideEffects.scheduleListen({ callId });
  yield* invalidateCallInvitePages(callId);
  yield* Option.match(Option.all({ resolved: subject, scope: circle }), {
    onNone: () => Effect.void,
    onSome: ({ resolved, scope }) =>
      analytics.forSubject(resolved).capture("call_started", {
        call_id: callId,
        post_id: scope.postId,
        scheduled: result.call.scheduledFor !== null,
        starter_kind: starter.kind,
        origin: result.call.origin,
      }),
  });

  return result;
});
