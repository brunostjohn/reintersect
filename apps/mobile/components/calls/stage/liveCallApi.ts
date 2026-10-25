import type { AnotherCallLiveError, CallNotJoinableError } from "@reintersect/effect/errors";
import type { CallJoinGrant, CallJoinOutcome, LiveCallApi } from "@/components/calls/stage/types";
import { Data, Duration, Effect, Schedule } from "effect";
import { endCallForEveryone } from "@/components/calls/callApi";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";

const JOIN_UNCOMMITTED_CALL_SCHEDULE = Schedule.exponential(Duration.millis(250)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(5)),
  Schedule.upTo(Duration.seconds(5)),
);

const JoinOutcome = Data.taggedEnum<CallJoinOutcome>();

const granted = (grant: CallJoinGrant) => JoinOutcome.Granted({ grant });

const unavailable = () => Effect.succeed(JoinOutcome.Unavailable());

const joinRequest = Effect.fn("calls.join")(function* (callId: string) {
  const client = yield* APIClient;

  return yield* client.Calls.joinCall({ path: { callId }, urlParams: {} }).pipe(
    Effect.retry({
      schedule: JOIN_UNCOMMITTED_CALL_SCHEDULE,
      while: (error) => error._tag === "CallNotFoundError",
    }),
    Effect.map(granted),
  );
});

const connectedJoinRequest = Effect.fn("calls.joinConnected")(function* (mirrorId: string) {
  const client = yield* APIClient;

  return yield* client.Calls.joinConnectedCall({ path: { mirrorId } }).pipe(Effect.map(granted));
});

const refusals = {
  CallNotJoinableError: ({ reason }: CallNotJoinableError) =>
    Effect.succeed(JoinOutcome.NotJoinable({ reason })),
  AnotherCallLiveError: ({ callId, postId }: AnotherCallLiveError) =>
    Effect.succeed(JoinOutcome.AnotherCallLive({ callId, postId })),
  CallNotFoundError: unavailable,
  CallAccessDeniedError: unavailable,
};

const requestCallJoin = (callId: string) =>
  ReintersectClientRuntime.runPromise(
    joinRequest(callId).pipe(
      Effect.catchTags(refusals),
      Effect.orElseSucceed(() => JoinOutcome.NetworkFailed()),
    ),
  );

const requestConnectedJoin = (mirrorId: string) =>
  ReintersectClientRuntime.runPromise(
    connectedJoinRequest(mirrorId).pipe(
      Effect.catchTags({
        ...refusals,
        ConnectCircleReadOnlyError: () => Effect.succeed(JoinOutcome.ReadOnly()),
      }),
      Effect.orElseSucceed(() => JoinOutcome.NetworkFailed()),
    ),
  );

const connectedRequest = Effect.fn("calls.connected")(function* (
  callId: string,
  participantSid: string,
) {
  const client = yield* APIClient;

  yield* client.Calls.connectedToCall({ path: { callId }, payload: { participantSid } });
});

const connectedMirrorRequest = Effect.fn("calls.connectedToConnected")(function* (
  mirrorId: string,
  participantSid: string,
) {
  const client = yield* APIClient;

  yield* client.Calls.connectedToConnectedCall({
    path: { mirrorId },
    payload: { participantSid },
  });
});

const endMirrorRequest = Effect.fn("calls.endConnected")(function* (mirrorId: string) {
  const client = yield* APIClient;

  yield* client.Calls.endConnectedCall({ path: { mirrorId } });
});

export const memberCallApi = (callId: string): LiveCallApi => ({
  join: () => requestCallJoin(callId),
  connected: (participantSid) =>
    ReintersectClientRuntime.runPromise(
      connectedRequest(callId, participantSid).pipe(Effect.ignore),
    ),
  end: () => endCallForEveryone(callId),
});

export const connectedCallApi = (mirrorId: string): LiveCallApi => ({
  join: () => requestConnectedJoin(mirrorId),
  connected: (participantSid) =>
    ReintersectClientRuntime.runPromise(
      connectedMirrorRequest(mirrorId, participantSid).pipe(Effect.ignore),
    ),
  end: () =>
    ReintersectClientRuntime.runPromise(
      endMirrorRequest(mirrorId).pipe(
        Effect.as(true),
        Effect.orElseSucceed(() => false),
      ),
    ),
});
