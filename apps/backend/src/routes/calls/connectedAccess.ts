import type { ConnectPeerStatus } from "@reintersect/database/generatedClient";
import type { Paid } from "#middleware/index";
import { PrismaService } from "@reintersect/database";
import { externalIdentity, requireRow } from "@reintersect/effect/calls";
import {
  CallAccessDeniedError,
  CallNotFoundError,
  ConnectCircleReadOnlyError,
} from "@reintersect/effect/errors";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Array, Effect, Option, pipe } from "effect";

type ConnectedCallAuth = Pick<Paid, "member" | "org">;

const isReceiving = (status: ConnectPeerStatus) =>
  pipe(CONNECT_RECEIVING_PEER_STATUSES, Array.contains(status));

export interface LoadConnectedCallOptions {
  readonly mirrorId: string;
  readonly auth: ConnectedCallAuth;
}

export const loadConnectedCall = Effect.fn("calls.connected.load")(function* ({
  mirrorId,
  auth,
}: LoadConnectedCallOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "call.mirror_id": mirrorId, "member.id": auth.member.id });

  const notFound = () => new CallNotFoundError({ callId: mirrorId });
  const mirror = yield* db.connectCallMirror
    .findFirst({
      where: { id: mirrorId, organizationId: auth.org.id },
      select: {
        id: true,
        teamId: true,
        originCallId: true,
        originPeer: { select: { connectionId: true, teamId: true, status: true } },
        replica: {
          select: {
            peerId: true,
            state: true,
            object: { select: { kind: true, originRowId: true, retractedAt: true } },
          },
        },
      },
    })
    .pipe(requireRow(notFound));

  yield* db.teamMember
    .findFirst({
      where: {
        teamId: mirror.teamId,
        memberId: auth.member.id,
        disabled: false,
        member: { deactivated: false, organizationId: auth.org.id },
      },
      select: { id: true },
    })
    .pipe(requireRow(() => new CallAccessDeniedError({ callId: mirrorId, reason: "notMember" })));

  const { connection, ...callerPeer } = yield* db.teamConnectionPeer
    .findFirst({
      where: {
        teamId: mirror.teamId,
        connectionId: mirror.originPeer.connectionId,
        kind: "reintersect",
      },
      include: { connection: { select: { secret: { select: { linkNonce: true } } } } },
    })
    .pipe(requireRow(() => new ConnectCircleReadOnlyError()));

  if (!isReceiving(callerPeer.status)) return yield* new ConnectCircleReadOnlyError();

  yield* assertCircleWritableViaPrisma(mirror.teamId);

  const shared = pipe(
    Option.fromNullable(mirror.replica),
    Option.filter(
      ({ peerId, state, object }) =>
        peerId === callerPeer.id &&
        state === "live" &&
        object.kind === "call" &&
        object.originRowId === mirror.originCallId &&
        object.retractedAt === null,
    ),
  );

  if (Option.isNone(shared)) return yield* notFound();

  const call = yield* db.call
    .findUnique({ where: { id: mirror.originCallId } })
    .pipe(requireRow(notFound));

  const { teamId } = call;

  if (teamId === null || teamId !== mirror.originPeer.teamId) return yield* notFound();
  if (!isReceiving(mirror.originPeer.status)) return yield* new ConnectCircleReadOnlyError();

  yield* assertCircleWritableViaPrisma(teamId);

  const linkNonce = yield* Option.match(Option.fromNullable(connection.secret), {
    onNone: () => Effect.dieMessage("A connected call's connection has no link secret"),
    onSome: (secret) => Effect.succeed(secret.linkNonce),
  });

  yield* Effect.annotateCurrentSpan({
    "call.id": call.id,
    "connect.connection_id": callerPeer.connectionId,
  });

  return {
    mirror: { id: mirror.id, teamId: mirror.teamId },
    call,
    callerPeer,
    linkNonce,
  };
});

export interface ConnectedCallerOptions {
  readonly callerPeerId: string;
  readonly memberId: string;
}

export const findConnectedCallerActor = Effect.fn("calls.connected.callerActor")(function* ({
  callerPeerId,
  memberId,
}: ConnectedCallerOptions) {
  const db = yield* PrismaService;

  return yield* db.actor
    .findUnique({
      where: {
        sourcePeerId_externalUserId: { sourcePeerId: callerPeerId, externalUserId: memberId },
      },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));
});

export const loadConnectedParticipant = Effect.fn("calls.connected.participant")(function* (
  options: LoadConnectedCallOptions,
) {
  const db = yield* PrismaService;

  const access = yield* loadConnectedCall(options);
  const denied = () =>
    new CallAccessDeniedError({ callId: options.mirrorId, reason: "notAllowed" });
  const actor = yield* findConnectedCallerActor({
    callerPeerId: access.callerPeer.id,
    memberId: options.auth.member.id,
  }).pipe(
    Effect.flatMap(Option.match({ onNone: () => Effect.fail(denied()), onSome: Effect.succeed })),
  );
  const participant = yield* db.callParticipant
    .findUnique({
      where: {
        callId_identity: { callId: access.call.id, identity: externalIdentity(actor.id) },
      },
    })
    .pipe(requireRow(denied));

  return { ...access, actorId: actor.id, participant };
});
