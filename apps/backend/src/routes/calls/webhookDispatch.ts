import type { Call } from "@reintersect/database/generatedClient";
import type { AnotherCallLiveError, CallNotFoundError } from "@reintersect/effect/errors";
import { HttpApiError } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import {
  applySessionJoined,
  applySessionLeft,
  markCallEnded,
  markCallLive,
  parseCallIdentity,
} from "@reintersect/effect/calls";
import {
  describeDisconnectReason,
  isStandardParticipant,
  type LiveKitWebhookEvent,
  type LiveKitWebhookParticipant,
  RedisClientService,
} from "@reintersect/effect/services";
import { Clock, Duration, Effect, Match, Option, pipe } from "effect";

const WEBHOOK_DEDUPE_TTL = Duration.days(1);

interface DispatchContext {
  readonly event: LiveKitWebhookEvent;
  readonly call: Call;
  readonly nowMs: number;
}

const standardParticipant = (event: LiveKitWebhookEvent) =>
  Option.filter(Option.fromNullable(event.participant), isStandardParticipant);

const markLiveForMember = (
  { call, nowMs }: DispatchContext,
  participant: LiveKitWebhookParticipant,
) =>
  pipe(
    parseCallIdentity(participant.identity),
    Option.filter(({ kind }) => kind === "member" && call.status === "scheduled"),
    Option.match({
      onNone: () => Effect.void,
      onSome: ({ id }) =>
        markCallLive({ callId: call.id, actorMemberId: id, nowMs }).pipe(Effect.asVoid),
    }),
  );

const onParticipantJoined = (context: DispatchContext) =>
  Option.match(standardParticipant(context.event), {
    onNone: () => Effect.void,
    onSome: (participant) =>
      markLiveForMember(context, participant).pipe(
        Effect.zipRight(
          applySessionJoined({
            callId: context.call.id,
            participantSid: participant.sid,
            identity: participant.identity,
            displayName: participant.name ?? "",
            nowMs: context.nowMs,
          }),
        ),
        Effect.asVoid,
      ),
  });

const onParticipantLeft = ({ event, call, nowMs }: DispatchContext) =>
  Option.match(standardParticipant(event), {
    onNone: () => Effect.void,
    onSome: (participant) =>
      applySessionLeft({
        callId: call.id,
        participantSid: participant.sid,
        reason: Option.match(Option.fromNullable(participant.disconnectReason), {
          onNone: () => event.event,
          onSome: describeDisconnectReason,
        }),
        nowMs,
      }).pipe(Effect.asVoid),
  });

const onRoomStarted = ({ call, nowMs }: DispatchContext) =>
  Effect.when(
    markCallLive({ callId: call.id, actorMemberId: call.createdById, nowMs }),
    () => call.status === "scheduled",
  ).pipe(Effect.asVoid);

const onRoomFinished = ({ call, nowMs }: DispatchContext) =>
  markCallEnded({ callId: call.id, reason: "roomFinished", endedById: null, nowMs }).pipe(
    Effect.asVoid,
  );

const dispatchLiveKitEvent = Effect.fn("calls.webhook.dispatch")(function* (
  event: LiveKitWebhookEvent,
) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const roomName = Option.fromNullable(event.room?.name);
  const call = yield* Option.match(roomName, {
    onNone: () => Effect.succeedNone,
    onSome: (name) =>
      db.call.findUnique({ where: { roomName: name } }).pipe(Effect.map(Option.fromNullable)),
  });

  if (Option.isNone(call)) {
    return yield* Effect.annotateCurrentSpan("livekit.webhook.unknown_room", true);
  }

  yield* Effect.annotateCurrentSpan("call.id", call.value.id);

  const context: DispatchContext = { event, call: call.value, nowMs };

  yield* Match.value(event.event).pipe(
    Match.when("room_started", () => onRoomStarted(context)),
    Match.when("room_finished", () => onRoomFinished(context)),
    Match.when("participant_joined", () => onParticipantJoined(context)),
    Match.whenOr("participant_left", "participant_connection_aborted", () =>
      onParticipantLeft(context),
    ),
    Match.orElse(() => Effect.void),
  );
});

const ignoreUnappliedEvent =
  (event: LiveKitWebhookEvent) =>
  ({ _tag }: AnotherCallLiveError | CallNotFoundError) =>
    Effect.logInfo("A LiveKit webhook did not apply", {
      eventId: event.id,
      event: event.event,
      tag: _tag,
    });

export const deliverLiveKitEvent = Effect.fn("calls.webhook.deliver")(function* (
  event: LiveKitWebhookEvent,
) {
  const redis = yield* RedisClientService;

  yield* Effect.annotateCurrentSpan({
    "livekit.webhook.id": event.id,
    "livekit.webhook.event": event.event,
  });

  const dedupeKey = `livekit:webhook:${event.id}`;
  const fresh = yield* redis
    .setIfAbsent(dedupeKey, "1", WEBHOOK_DEDUPE_TTL)
    .pipe(
      Effect.catchTag("RedisError", () =>
        Effect.logWarning("Deduplicating a LiveKit webhook failed", { eventId: event.id }).pipe(
          Effect.as(true),
        ),
      ),
    );

  if (!fresh) return yield* Effect.annotateCurrentSpan("livekit.webhook.duplicate", true);

  const releaseForRedelivery = redis.delete(dedupeKey).pipe(
    Effect.catchTag("RedisError", () =>
      Effect.logWarning("Releasing a LiveKit webhook for redelivery failed", {
        eventId: event.id,
      }),
    ),
  );

  yield* dispatchLiveKitEvent(event).pipe(
    Effect.catchTags({
      AnotherCallLiveError: ignoreUnappliedEvent(event),
      CallNotFoundError: ignoreUnappliedEvent(event),
    }),
    Effect.catchAll((error) =>
      Effect.logWarning("Applying a LiveKit webhook failed; asking LiveKit to retry", {
        eventId: event.id,
        event: event.event,
        roomName: event.room?.name ?? null,
        tag: error._tag,
      }).pipe(
        Effect.zipRight(releaseForRedelivery),
        Effect.zipRight(Effect.fail(new HttpApiError.ServiceUnavailable())),
      ),
    ),
  );
});
