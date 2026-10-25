import type { CallLiveItemWire } from "@reintersect/effect/schema/callLive";
import type { BackendAnalyticsEventProperties } from "@reintersect/effect/services";
import type { ListenerCall, ListeningCall } from "./types";
import { PrismaService } from "@reintersect/database";
import { loadMemberSubject, parseCallIdentity } from "@reintersect/effect/calls";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Match, Option } from "effect";

const MS_PER_TENTH_MINUTE = 6000;

type ListenerDropReason = BackendAnalyticsEventProperties["call_listener_dropped"]["reason"];

type CallNoteScope = BackendAnalyticsEventProperties["call_note_recorded"]["scope"];

const listenerSession = Effect.fn("calls.live.analyticsSession")(function* (call: ListeningCall) {
  const analytics = yield* AnalyticsService;

  return analytics.forSubject({
    memberId: call.createdByMemberId,
    orgId: call.organizationId,
    userId: call.createdByUserId,
    circleId: Option.getOrUndefined(Option.map(call.circle, ({ teamId }) => teamId)),
  });
});

const inCircle = (call: ListenerCall): ListeningCall => ({ ...call, circle: Option.some(call) });

export interface CaptureListenerStartedOptions {
  readonly call: ListeningCall;
  readonly tracks: number;
}

export const captureListenerStarted = Effect.fn("calls.live.captureListenerStarted")(function* ({
  call,
  tracks,
}: CaptureListenerStartedOptions) {
  const session = yield* listenerSession(call);

  yield* session.capture("call_listener_started", { call_id: call.callId, tracks });
});

export interface CaptureListenerDroppedOptions {
  readonly call: ListeningCall;
  readonly reason: ListenerDropReason;
}

export const captureListenerDropped = Effect.fn("calls.live.captureListenerDropped")(function* ({
  call,
  reason,
}: CaptureListenerDroppedOptions) {
  const session = yield* listenerSession(call);

  yield* session.capture("call_listener_dropped", { call_id: call.callId, reason });
});

export interface CaptureTranscriptLiveMinutesOptions {
  readonly call: ListeningCall;
  readonly listenedMs: number;
  readonly tracks: number;
  readonly segmentCount: number;
}

export const captureTranscriptLiveMinutes = Effect.fn("calls.live.captureLiveMinutes")(function* ({
  call,
  listenedMs,
  tracks,
  segmentCount,
}: CaptureTranscriptLiveMinutesOptions) {
  const session = yield* listenerSession(call);

  yield* session.capture("call_transcript_live_minutes", {
    call_id: call.callId,
    minutes: Math.round(listenedMs / MS_PER_TENTH_MINUTE) / 10,
    tracks,
    segment_count: segmentCount,
  });
});

export const captureListenerFailed = Effect.fn("calls.live.captureListenerFailed")(function* (
  callId: string,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const call = yield* db.call
    .findUnique({ where: { id: callId }, select: { createdById: true, teamId: true } })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(call)) return;

  const subject = yield* loadMemberSubject({
    memberId: call.value.createdById,
    circleId: call.value.teamId,
  });

  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: (resolved) =>
      analytics
        .forSubject(resolved)
        .capture("call_listener_dropped", { call_id: callId, reason: "internal" }),
  });
});

export interface CaptureNoteRecordedOptions {
  readonly call: ListenerCall;
  readonly itemId: string;
  readonly queuedInitiation: boolean;
  readonly scope: CallNoteScope;
  readonly speakerMemberId: string;
}

export const captureNoteRecorded = Effect.fn("calls.live.captureNoteRecorded")(function* ({
  call,
  itemId,
  queuedInitiation,
  scope,
  speakerMemberId,
}: CaptureNoteRecordedOptions) {
  const analytics = yield* AnalyticsService;

  const subject = yield* loadMemberSubject({ memberId: speakerMemberId, circleId: call.teamId });

  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: (speaker) =>
      analytics.forSubject(speaker).capture("call_note_recorded", {
        $insert_id: `note-${itemId}`,
        call_id: call.callId,
        queued_initiation: queuedInitiation,
        scope,
      }),
  });
});

const ownerKind = ({
  ownerIdentity,
  ownerMemberId,
}: Pick<CallLiveItemWire, "ownerIdentity" | "ownerMemberId">) =>
  Option.match(Option.flatMap(Option.fromNullable(ownerIdentity), parseCallIdentity), {
    onNone: () => "none" as const,
    onSome: ({ kind }) =>
      Match.value(kind).pipe(
        Match.when("member", () => "member" as const),
        Match.when("external", () => "external" as const),
        Match.whenOr("guest", "agent", () => "guest" as const),
        Match.when("voice", () =>
          ownerMemberId === null ? ("guest" as const) : ("member" as const),
        ),
        Match.exhaustive,
      ),
  });

export interface CaptureLiveItemConfirmedOptions {
  readonly call: ListenerCall;
  readonly item: CallLiveItemWire;
}

export const captureLiveItemConfirmed = Effect.fn("calls.live.captureLiveItemConfirmed")(
  function* ({ call, item }: CaptureLiveItemConfirmedOptions) {
    const session = yield* listenerSession(inCircle(call));

    yield* session.capture("call_live_item_confirmed", {
      $insert_id: `live-item-${item.id}`,
      call_id: call.callId,
      kind: item.kind,
      owner_kind: ownerKind(item),
    });
  },
);
