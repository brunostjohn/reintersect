import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import { CALL_DO_IT_TOPIC, CallDoItWire } from "#schema/callLive";
import { LiveKit } from "#services/livekit/index";
import { RedisClientService } from "#services/redis";
import { memberIdentity } from "./identity";
import {
  CALL_LIVE_DO_ITS_MAX,
  CALL_LIVE_GESTURE_TTL,
  callLiveDoItKey,
  callLiveDoItsKey,
} from "./liveKeys";

const StoredDoItsSchema = Schema.parseJson(Schema.Array(CallDoItWire));

export interface CallDoItClaimOptions {
  readonly callId: string;
  readonly echoId: string;
}

export interface ClaimDoItOptions extends CallDoItClaimOptions {
  readonly memberId: string;
}

export const claimDoIt = Effect.fn("calls.doIt.claim")(function* ({
  callId,
  echoId,
  memberId,
}: ClaimDoItOptions) {
  const redis = yield* RedisClientService;

  return yield* redis.setIfAbsent(
    callLiveDoItKey({ callId, echoId }),
    memberId,
    CALL_LIVE_GESTURE_TTL,
  );
});

export const releaseDoIt = Effect.fn("calls.doIt.release")(function* (
  options: CallDoItClaimOptions,
) {
  const redis = yield* RedisClientService;

  yield* redis.delete(callLiveDoItKey(options));
});

export const readDoIts = Effect.fn("calls.doIt.read")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const stored = yield* redis.get(callLiveDoItsKey(callId));

  return yield* Option.match(Option.fromNullable(stored), {
    onNone: () => Effect.succeed(Array.empty<CallDoItWire>()),
    onSome: (json) =>
      Schema.decodeUnknown(StoredDoItsSchema)(json).pipe(
        Effect.catchTag("ParseError", (error) =>
          Effect.logWarning("Dropped an unreadable Do it list", { callId, error }).pipe(
            Effect.as(Array.empty<CallDoItWire>()),
          ),
        ),
      ),
  });
});

interface WriteDoItsOptions {
  readonly callId: string;
  readonly doIts: ReadonlyArray<CallDoItWire>;
}

const writeDoIts = Effect.fn("calls.doIt.write")(function* ({ callId, doIts }: WriteDoItsOptions) {
  const redis = yield* RedisClientService;

  const encoded = yield* Schema.encode(StoredDoItsSchema)(
    Array.takeRight(doIts, CALL_LIVE_DO_ITS_MAX),
  ).pipe(Effect.orDie);

  yield* redis.set(callLiveDoItsKey(callId), encoded, { expire: CALL_LIVE_GESTURE_TTL });
});

export interface AppendDoItOptions {
  readonly callId: string;
  readonly doIt: CallDoItWire;
}

export const appendDoIt = Effect.fn("calls.doIt.append")(function* ({
  callId,
  doIt,
}: AppendDoItOptions) {
  const stored = yield* readDoIts(callId);

  yield* writeDoIts({
    callId,
    doIts: Array.append(
      Array.filter(stored, ({ echoId }) => echoId !== doIt.echoId),
      doIt,
    ),
  });
});

export interface UpdateDoItOptions extends CallDoItClaimOptions {
  readonly update: (doIt: CallDoItWire) => CallDoItWire;
}

export const updateDoIt = Effect.fn("calls.doIt.update")(function* ({
  callId,
  echoId,
  update,
}: UpdateDoItOptions) {
  const stored = yield* readDoIts(callId);
  const current = Array.findFirst(stored, (doIt) => doIt.echoId === echoId);

  if (Option.isNone(current)) return Option.none<CallDoItWire>();

  const next = update(current.value);

  yield* writeDoIts({
    callId,
    doIts: Array.map(stored, (doIt) => (doIt.echoId === echoId ? next : doIt)),
  });

  return Option.some(next);
});

export const presentMemberIdentities = Effect.fn("calls.doIt.presentMembers")(function* (
  callId: string,
) {
  const db = yield* PrismaService;

  const present = yield* db.callParticipant.findMany({
    where: { callId, kind: "member", present: true, memberId: { not: null } },
    select: { memberId: true },
  });

  return Array.filterMap(present, ({ memberId }) =>
    Option.map(Option.fromNullable(memberId), memberIdentity),
  );
});

export interface PublishDoItOptions {
  readonly roomName: string;
  readonly doIt: CallDoItWire;
  readonly destinationIdentities: ReadonlyArray<string>;
}

export const publishDoIt = Effect.fn("calls.doIt.publish")(function* ({
  roomName,
  doIt,
  destinationIdentities,
}: PublishDoItOptions) {
  const liveKit = yield* LiveKit;

  if (!Array.isNonEmptyReadonlyArray(destinationIdentities)) return;

  const payload = yield* Schema.encode(CallDoItWire)(doIt).pipe(Effect.orDie);

  yield* liveKit.sendData({
    room: roomName,
    topic: CALL_DO_IT_TOPIC,
    payload,
    destinationIdentities,
  });
});

export interface ShareDoItOptions {
  readonly call: { readonly id: string; readonly roomName: string };
  readonly doIt: CallDoItWire;
}

export const shareDoIt = Effect.fn("calls.doIt.share")(function* ({
  call,
  doIt,
}: ShareDoItOptions) {
  const destinationIdentities = yield* presentMemberIdentities(call.id);

  yield* publishDoIt({ roomName: call.roomName, doIt, destinationIdentities });
});
