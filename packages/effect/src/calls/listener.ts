import type { Call } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Config, Effect, Option, pipe } from "effect";
import { CallNotLiveError, CallsConfigurationError } from "#errors/index";
import { LiveKit } from "#services/livekit/index";
import { CALL_LISTENER_NAME } from "./constants";
import { agentIdentity } from "./identity";
import { lockCallForUpdate } from "./rows";

const LISTENER_TOKEN_TTL_SECONDS = 3600;
const LISTENING_TRANSCRIPT_VERSION = 1;

const liveKitUrl = Config.string("LIVEKIT_URL").pipe(
  Effect.mapError(
    () =>
      new CallsConfigurationError({
        service: "livekit",
        message: "The LiveKit URL is unavailable",
      }),
  ),
);

export interface MintListenerJoinOptions {
  readonly call: Pick<Call, "id" | "roomName">;
}

export const mintListenerJoin = Effect.fn("calls.mintListenerJoin")(function* ({
  call,
}: MintListenerJoinOptions) {
  const liveKit = yield* LiveKit;

  yield* Effect.annotateCurrentSpan("call.id", call.id);

  const url = yield* liveKitUrl;
  const identity = agentIdentity(call.id);
  const token = yield* liveKit.mintToken({
    identity,
    name: CALL_LISTENER_NAME,
    room: call.roomName,
    canPublish: false,
    canPublishData: true,
    kind: "agent",
    ttlSeconds: LISTENER_TOKEN_TTL_SECONDS,
    attributes: { role: "listener" },
  });

  return { url, token, identity };
});

export interface EvictStaleListenerOptions {
  readonly roomName: string;
  readonly callId: string;
}

export const evictStaleListener = Effect.fn("calls.evictStaleListener")(function* ({
  roomName,
  callId,
}: EvictStaleListenerOptions) {
  const liveKit = yield* LiveKit;

  yield* Effect.annotateCurrentSpan("call.id", callId);

  yield* liveKit.removeParticipant({ room: roomName, identity: agentIdentity(callId) });
});

export interface OpenListenSessionOptions {
  readonly callId: string;
  readonly runId: string;
  readonly nowMs: number;
}

export const openListenSession = Effect.fn("calls.openListenSession")(function* ({
  callId,
  runId,
  nowMs,
}: OpenListenSessionOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.listen_run_id": runId });

  return yield* db.$transaction(
    Effect.gen(function* () {
      const call = yield* lockCallForUpdate(callId);

      if (call.status !== "live") return yield* new CallNotLiveError({ callId });

      const transcriptVersion = Math.max(call.transcriptVersion, LISTENING_TRANSCRIPT_VERSION);
      const timelineOriginMs = pipe(
        Option.fromNullable(call.timelineOriginMs),
        Option.map(Number),
        Option.getOrElse(() => (call.startedAt ?? call.createdAt).getTime()),
      );

      yield* db.call.update({
        where: { id: callId },
        data: { transcriptVersion, timelineOriginMs: BigInt(timelineOriginMs) },
      });

      const session = yield* db.callListenSession.create({
        data: { callId, runId, startedAt: new Date(nowMs) },
        select: { id: true },
      });
      const newest = yield* db.callTranscriptSegment.aggregate({
        where: { callId, transcriptVersion },
        _max: { seq: true },
      });

      return {
        sessionId: session.id,
        transcriptVersion,
        timelineOriginMs,
        nextSeq: (newest._max.seq ?? -1) + 1,
      };
    }),
  );
});

export interface CloseListenSessionOptions {
  readonly runId: string;
  readonly endReason: string;
  readonly pausedMs: number;
  readonly segmentCount: number;
  readonly nowMs: number;
}

export const closeListenSession = Effect.fn("calls.closeListenSession")(function* ({
  runId,
  endReason,
  pausedMs,
  segmentCount,
  nowMs,
}: CloseListenSessionOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "call.listen_run_id": runId,
    "call.listen_end_reason": endReason,
  });

  const closed = yield* db.callListenSession.updateMany({
    where: { runId, endedAt: null },
    data: { endedAt: new Date(nowMs), endReason, pausedMs, segmentCount },
  });

  return closed.count > 0;
});
