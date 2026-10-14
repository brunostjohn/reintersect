import type { Call, CallEndReason, CallStatus } from "@reintersect/database/generatedClient";
import type { CallActor } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { AnalyticsService } from "#services/analytics/index";
import { writeCallEvent } from "./activity";
import { loadMemberSubject } from "./analytics";
import { CALL_NEVER_JOINED_MS } from "./constants";
import { deleteRoomBestEffort, syncMembersInCall } from "./participants";
import { captureDmCallEnded } from "./ring";
import { lockCallForUpdate } from "./rows";
import { circleScopeOf, isDmCall } from "./scope";
import { CallSideEffects, invalidateCallInvitePages } from "./sideEffects";

const OPEN_STATUSES: ReadonlyArray<CallStatus> = ["scheduled", "live"];

export interface MarkCallEndedOptions {
  readonly callId: string;
  readonly reason: CallEndReason;
  readonly endedById: string | null;
  readonly endedByActorId?: string;
  readonly nowMs: number;
}

const endingActor = ({
  endedById,
  endedByActorId,
}: Pick<MarkCallEndedOptions, "endedById" | "endedByActorId">) =>
  pipe(
    Option.fromNullable(endedById),
    Option.map((memberId): CallActor => ({ kind: "member", memberId })),
    Option.orElse(() =>
      Option.map(
        Option.fromNullable(endedByActorId),
        (actorId): CallActor => ({ kind: "external", actorId }),
      ),
    ),
  );

export const markCallEnded = Effect.fn("calls.markCallEnded")(function* ({
  callId,
  reason,
  endedById,
  endedByActorId,
  nowMs,
}: MarkCallEndedOptions) {
  const db = yield* PrismaService;
  const sideEffects = yield* CallSideEffects;
  const analytics = yield* AnalyticsService;

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.end_reason": reason });

  const now = new Date(nowMs);
  const result = yield* db.$transaction(
    Effect.gen(function* () {
      const locked = yield* lockCallForUpdate(callId);

      if (!Array.contains(OPEN_STATUSES, locked.status)) {
        return { claimed: false, call: locked, participantCount: 0, guestCount: 0 };
      }

      const started = locked.startedAt !== null;
      const data = {
        status: "ended",
        endedAt: now,
        endReason: reason,
        endedById,
        durationSeconds: Option.match(Option.fromNullable(locked.startedAt), {
          onNone: () => 0,
          onSome: (startedAt) => Math.max(0, Math.round((nowMs - startedAt.getTime()) / 1000)),
        }),
        presentCount: 0,
        presentMemberCount: 0,
        processingStatus: started ? "transcribing" : "skipped",
        liveHeadline: null,
        liveHeadlineAt: null,
      } as const;

      const circle = circleScopeOf(locked);
      const ended = yield* db.call.updateMany({
        where: { id: callId, status: { in: [...OPEN_STATUSES] } },
        data,
      });
      yield* Effect.transposeMapOption(circle, ({ postId }) =>
        db.teamMessageBoardPost.updateMany({
          where: { id: postId, liveCallId: callId },
          data: { liveCallId: null },
        }),
      );
      yield* db.callParticipantSession.updateMany({
        where: { callId, leftAt: null },
        data: { leftAt: now, leftReason: "callEnded" },
      });
      yield* db.callParticipant.updateMany({
        where: { callId, present: true },
        data: { present: false, lastLeftAt: now },
      });
      yield* syncMembersInCall({ callId, nowMs });
      yield* Effect.transposeMapOption(
        Option.filter(circle, () => started),
        ({ postId, teamId }) =>
          writeCallEvent({
            kind: "callEnded",
            callId,
            postId,
            teamId,
            actor: endingActor({ endedById, endedByActorId }),
            atMs: nowMs,
          }),
      );

      const joined = yield* db.callParticipant.findMany({
        where: { callId, joinCount: { gt: 0 }, kind: { in: ["member", "guest", "external"] } },
        select: { kind: true },
      });
      const call: Call = { ...locked, ...data };

      return {
        claimed: ended.count > 0,
        call,
        participantCount: joined.length,
        guestCount: Array.filter(joined, ({ kind }) => kind === "guest").length,
      };
    }),
  );

  if (!result.claimed) return { claimed: false, call: result.call };

  const subject = yield* loadMemberSubject({
    memberId: endedById ?? result.call.createdById,
    circleId: result.call.teamId,
  });

  yield* deleteRoomBestEffort(result.call.roomName);
  yield* sideEffects.removeCallNotifications(callId);
  yield* Effect.when(
    sideEffects.scheduleFinalize({ callId, processingAttempt: result.call.processingAttempt }),
    () => result.call.processingStatus === "transcribing",
  );
  yield* invalidateCallInvitePages(callId);
  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: (resolved) =>
      analytics.forSubject(resolved).capture("call_ended", {
        call_id: callId,
        duration_seconds: result.call.durationSeconds ?? 0,
        participant_count: result.participantCount,
        guest_count: result.guestCount,
        end_reason: reason,
      }),
  });
  yield* Effect.when(
    captureDmCallEnded({ call: result.call, endedById }),
    () => isDmCall(result.call) && result.call.ringOutcome === "answered",
  );
  yield* Effect.when(sideEffects.settleDmCall({ callId }), () => isDmCall(result.call));

  return { claimed: true, call: result.call };
});

export interface CancelNeverJoinedOptions {
  readonly callId: string;
  readonly nowMs: number;
}

export const cancelNeverJoined = Effect.fn("calls.cancelNeverJoined")(function* ({
  callId,
  nowMs,
}: CancelNeverJoinedOptions) {
  const db = yield* PrismaService;
  const sideEffects = yield* CallSideEffects;
  const analytics = yield* AnalyticsService;

  yield* Effect.annotateCurrentSpan("call.id", callId);

  const result = yield* db.$transaction(
    Effect.gen(function* () {
      const locked = yield* lockCallForUpdate(callId);
      const anchorMs = (locked.scheduledFor ?? locked.createdAt).getTime();
      const abandoned =
        locked.status === "scheduled" &&
        locked.startedAt === null &&
        nowMs >= anchorMs + CALL_NEVER_JOINED_MS;

      if (!abandoned) return { claimed: false, call: locked };

      const data = {
        status: "cancelled",
        endedAt: new Date(nowMs),
        endReason: "neverJoined",
        durationSeconds: 0,
        presentCount: 0,
        presentMemberCount: 0,
        processingStatus: "skipped",
      } as const;
      const cancelled = yield* db.call.updateMany({
        where: { id: callId, status: "scheduled", startedAt: null },
        data,
      });
      const call: Call = { ...locked, ...data };

      return { claimed: cancelled.count > 0, call };
    }),
  );

  if (!result.claimed) return result;

  const subject = yield* loadMemberSubject({
    memberId: result.call.createdById,
    circleId: result.call.teamId,
  });

  yield* deleteRoomBestEffort(result.call.roomName);
  yield* sideEffects.removeCallNotifications(callId);
  yield* invalidateCallInvitePages(callId);
  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: (resolved) =>
      analytics.forSubject(resolved).capture("call_ended", {
        call_id: callId,
        duration_seconds: 0,
        participant_count: 0,
        guest_count: 0,
        end_reason: "neverJoined",
      }),
  });

  return result;
});
