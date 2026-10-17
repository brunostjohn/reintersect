import type { ListenerCall } from "./types";
import {
  CALL_LIVE_STATE_TTL,
  callLiveEchoesKey,
  callLiveEchoThrottleKey,
} from "@reintersect/effect/calls";
import { CallEchoWire } from "@reintersect/effect/schema/callLive";
import { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import { ECHO_THROTTLE } from "./constants";

const StoredEchoesSchema = Schema.parseJson(Schema.Array(CallEchoWire));

export const listEchoes = Effect.fn("calls.live.echoes.list")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const stored = yield* redis.get(callLiveEchoesKey(callId));

  return yield* Option.match(Option.fromNullable(stored), {
    onNone: () => Effect.succeed(Array.empty<CallEchoWire>()),
    onSome: (json) =>
      Schema.decodeUnknown(StoredEchoesSchema)(json).pipe(
        Effect.catchTag("ParseError", (error) =>
          Effect.logWarning("Dropped an unreadable live echo list", { callId, error }).pipe(
            Effect.as(Array.empty<CallEchoWire>()),
          ),
        ),
      ),
  });
});

export interface AppendEchoOptions {
  readonly callId: string;
  readonly echo: CallEchoWire;
}

export const appendEcho = Effect.fn("calls.live.echoes.append")(function* ({
  callId,
  echo,
}: AppendEchoOptions) {
  const redis = yield* RedisClientService;

  const echoes = yield* listEchoes(callId);

  if (Array.some(echoes, ({ id }) => id === echo.id)) return;

  const encoded = yield* Schema.encode(StoredEchoesSchema)(Array.append(echoes, echo));

  yield* redis.set(callLiveEchoesKey(callId), encoded, { expire: CALL_LIVE_STATE_TTL });
});

export const claimEchoSlot = Effect.fn("calls.live.echoes.claimSlot")(function* (callId: string) {
  const redis = yield* RedisClientService;

  return yield* redis.setIfAbsent(callLiveEchoThrottleKey(callId), "1", ECHO_THROTTLE);
});

export const isThrottled = Effect.fn("calls.live.echoes.isThrottled")(function* (callId: string) {
  const redis = yield* RedisClientService;

  return yield* redis.has(callLiveEchoThrottleKey(callId));
});

export type EchoCall = Pick<
  ListenerCall,
  "callId" | "createdByMemberId" | "createdByUserId" | "organizationId" | "teamId"
>;

export interface KeepShownEchoOptions {
  readonly call: EchoCall;
  readonly echo: CallEchoWire;
  readonly appending: Effect.Semaphore;
}

export const keepShownEcho = Effect.fn("calls.live.echoes.keepShown")(function* ({
  call,
  echo,
  appending,
}: KeepShownEchoOptions) {
  const analytics = yield* AnalyticsService;

  yield* appending.withPermits(1)(appendEcho({ callId: call.callId, echo }));
  yield* analytics
    .forSubject({
      memberId: call.createdByMemberId,
      orgId: call.organizationId,
      userId: call.createdByUserId,
      circleId: call.teamId,
    })
    .capture("call_echo_shown", {
      $insert_id: `echo-${echo.id}`,
      call_id: call.callId,
      kind: echo.kind,
    })
    .pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not capture a shown call echo", { callId: call.callId, cause }),
      ),
    );
});
