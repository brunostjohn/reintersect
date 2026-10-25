import type { Call, CallParticipant } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Array, Config, Effect, Option, pipe } from "effect";
import {
  CallNotJoinableError,
  type CallNotJoinableReason,
  CallsConfigurationError,
} from "#errors/index";
import { CALL_ROOM_ATTRIBUTE } from "#schema/callLive";
import { LiveKit } from "#services/livekit/index";
import { joinWindowOpen } from "./access";
import { externalDisplayName } from "./connected";
import { CALL_ROOM_MAX_PARTICIPANTS, CALL_TOKEN_TTL_MS } from "./constants";
import { guestState } from "./guest";
import { externalIdentity, memberIdentity } from "./identity";

const TOKEN_TTL_SECONDS = CALL_TOKEN_TTL_MS / 1000;

export const CALL_ROOM_DEVICE_VALUE = "1";

interface JoinRule {
  readonly reason: CallNotJoinableReason;
  readonly blocks: (call: Call, nowMs: number) => boolean;
}

const MEMBER_JOIN_RULES: ReadonlyArray<JoinRule> = [
  { reason: "ended", blocks: (call) => call.status === "ended" },
  { reason: "cancelled", blocks: (call) => call.status === "cancelled" },
  { reason: "tooEarly", blocks: (call, nowMs) => !joinWindowOpen({ call, nowMs }) },
  { reason: "full", blocks: (call) => call.presentCount >= CALL_ROOM_MAX_PARTICIPANTS },
];

const GUEST_JOIN_RULES: ReadonlyArray<JoinRule> = [
  ...MEMBER_JOIN_RULES,
  { reason: "lobby", blocks: (call, nowMs) => guestState({ call, nowMs }) !== "joinable" },
];

interface AssertJoinableOptions {
  readonly call: Call;
  readonly nowMs: number;
  readonly rules: ReadonlyArray<JoinRule>;
}

const assertJoinable = ({ call, nowMs, rules }: AssertJoinableOptions) =>
  pipe(
    rules,
    Array.findFirst((rule) => rule.blocks(call, nowMs)),
    Option.match({
      onNone: () => Effect.void,
      onSome: ({ reason }) => Effect.fail(new CallNotJoinableError({ callId: call.id, reason })),
    }),
  );

const liveKitUrl = Config.string("LIVEKIT_URL").pipe(
  Effect.mapError(
    () =>
      new CallsConfigurationError({
        service: "livekit",
        message: "The LiveKit URL is unavailable",
      }),
  ),
);

export const ensureCallRoom = Effect.fn("calls.ensureCallRoom")(function* (
  call: Pick<Call, "id" | "postId" | "teamId" | "roomName" | "roomSid">,
) {
  const db = yield* PrismaService;
  const liveKit = yield* LiveKit;

  yield* Effect.annotateCurrentSpan("call.id", call.id);

  const room = yield* liveKit.ensureRoom({
    name: call.roomName,
    metadata: JSON.stringify({ callId: call.id, postId: call.postId, teamId: call.teamId }),
  });

  yield* Option.match(Option.fromNullable(room.sid), {
    onNone: () => Effect.void,
    onSome: (roomSid) =>
      db.call.updateMany({ where: { id: call.id, roomSid: null }, data: { roomSid } }),
  });

  return room;
});

export interface CallJoinMember {
  readonly id: string;
  readonly name: string;
}

export interface MintMemberJoinOptions {
  readonly call: Call;
  readonly member: CallJoinMember;
  readonly nowMs: number;
  readonly roomDevice: boolean;
}

export const mintMemberJoin = Effect.fn("calls.mintMemberJoin")(function* ({
  call,
  member,
  nowMs,
  roomDevice,
}: MintMemberJoinOptions) {
  const liveKit = yield* LiveKit;

  yield* Effect.annotateCurrentSpan({
    "call.id": call.id,
    "member.id": member.id,
    "call.room_device": roomDevice,
  });
  yield* assertJoinable({ call, nowMs, rules: MEMBER_JOIN_RULES });

  const url = yield* liveKitUrl;
  const identity = memberIdentity(member.id);
  const token = yield* liveKit.mintToken({
    identity,
    name: member.name,
    room: call.roomName,
    canPublish: true,
    canUpdateOwnMetadata: true,
    ttlSeconds: TOKEN_TTL_SECONDS,
    attributes: roomDevice
      ? { name: member.name, [CALL_ROOM_ATTRIBUTE]: CALL_ROOM_DEVICE_VALUE }
      : { name: member.name },
  });

  return { url, token, identity, ttlSeconds: TOKEN_TTL_SECONDS };
});

export interface MintGuestJoinOptions {
  readonly call: Call;
  readonly participant: Pick<CallParticipant, "id" | "identity" | "guestName">;
  readonly nowMs: number;
}

export const mintGuestJoin = Effect.fn("calls.mintGuestJoin")(function* ({
  call,
  participant,
  nowMs,
}: MintGuestJoinOptions) {
  const liveKit = yield* LiveKit;

  yield* Effect.annotateCurrentSpan({ "call.id": call.id, "call.participant_id": participant.id });
  yield* assertJoinable({ call, nowMs, rules: GUEST_JOIN_RULES });

  const url = yield* liveKitUrl;
  const name = participant.guestName ?? "Guest";
  const token = yield* liveKit.mintToken({
    identity: participant.identity,
    name,
    room: call.roomName,
    canPublish: true,
    ttlSeconds: TOKEN_TTL_SECONDS,
    attributes: { name },
  });

  return { url, token, identity: participant.identity, ttlSeconds: TOKEN_TTL_SECONDS };
});

export interface CallJoinExternal {
  readonly actorId: string;
  readonly name: string;
  readonly workspaceName: string;
}

export interface MintExternalJoinOptions {
  readonly call: Call;
  readonly external: CallJoinExternal;
  readonly nowMs: number;
}

export const mintExternalJoin = Effect.fn("calls.mintExternalJoin")(function* ({
  call,
  external,
  nowMs,
}: MintExternalJoinOptions) {
  const liveKit = yield* LiveKit;

  yield* Effect.annotateCurrentSpan({ "call.id": call.id, "actor.id": external.actorId });
  yield* assertJoinable({ call, nowMs, rules: MEMBER_JOIN_RULES });

  const url = yield* liveKitUrl;
  const identity = externalIdentity(external.actorId);
  const token = yield* liveKit.mintToken({
    identity,
    name: externalDisplayName(external),
    room: call.roomName,
    canPublish: true,
    ttlSeconds: TOKEN_TTL_SECONDS,
    attributes: { name: external.name, workspace: external.workspaceName, kind: "external" },
  });

  return { url, token, identity, ttlSeconds: TOKEN_TTL_SECONDS };
});
