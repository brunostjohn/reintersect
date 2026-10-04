import type { CallStatus } from "@reintersect/database/generatedClient";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_USER_ID, REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { externalIdentity } from "@reintersect/effect/calls";
import { Effect } from "effect";
import { BRUNO_OWNER_FABIA_MEMBER, seedHostCircle } from "#connect/testFixtures";
import { seedCall } from "./callTestFixtures";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

export interface SeedConnectedCallOptions {
  readonly status: CallStatus;
  readonly scheduledFor?: Date | null;
  readonly startedAt?: Date | null;
  readonly presentMemberCount?: number;
}

export const seedConnectedCall = Effect.fn("test.seedConnectedCall")(function* ({
  status,
  scheduledFor = null,
  startedAt = null,
  presentMemberCount = 0,
}: SeedConnectedCallOptions) {
  const db = yield* PrismaService;

  const callId = createId();
  const mirrorId = createId();
  const sandboxBruno = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
    select: { id: true },
  });
  const originTeamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
  const peerTeamId = yield* seedHostCircle(
    [{ memberId: sandboxBruno.id, role: "owner" }],
    SANDBOX_ORG_ID,
  );
  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });
  const hostPeer = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "host",
      status: "active",
      teamId: originTeamId,
      organizationId: REINTERSECT_ORG_ID,
      displayName: "Reintersect",
    },
  });
  const peer = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status: "active",
      teamId: peerTeamId,
      organizationId: SANDBOX_ORG_ID,
      displayName: "Sandbox",
    },
  });
  const call = yield* seedCall({
    callId,
    status,
    teamId: originTeamId,
    scheduledFor,
    startedAt,
    presentMemberCount,
  });
  const peerPost = yield* db.teamMessageBoardPost.create({
    data: {
      authorId: sandboxBruno.id,
      teamId: peerTeamId,
      title: doc("Launch plan"),
      content: doc("Let us agree the launch plan."),
    },
  });
  const object = yield* db.connectObject.create({
    data: {
      connectionId: connection.id,
      originPeerId: hostPeer.id,
      kind: "call",
      originRowId: callId,
    },
  });

  yield* db.connectCallMirror.create({
    data: {
      id: mirrorId,
      originPeerId: hostPeer.id,
      originCallId: callId,
      organizationId: SANDBOX_ORG_ID,
      teamId: peerTeamId,
      postId: peerPost.id,
      originWorkspaceName: "Reintersect",
      status,
    },
  });
  yield* db.connectReplica.create({
    data: { objectId: object.id, peerId: peer.id, callMirrorId: mirrorId, state: "live" },
  });

  const auth = {
    member: {
      id: sandboxBruno.id,
      role: "owner",
      userId: BRUNO_USER_ID,
      organizationId: SANDBOX_ORG_ID,
      createdAt: new Date(0),
    },
    org: { id: SANDBOX_ORG_ID, name: "Sandbox" },
    user: { id: BRUNO_USER_ID, email: "bruno@example.com", firstName: "Bruno", lastName: null },
    session: { userId: BRUNO_USER_ID },
  };

  return {
    auth,
    call,
    callId,
    connectionId: connection.id,
    hostPeerId: hostPeer.id,
    mirrorId,
    objectId: object.id,
    peerId: peer.id,
    peerTeamId,
    sandboxMemberId: sandboxBruno.id,
  };
});

export interface CallerActorOptions {
  readonly peerId: string;
  readonly sandboxMemberId: string;
}

export const callerActor = Effect.fn("test.callerActor")(function* ({
  peerId,
  sandboxMemberId,
}: CallerActorOptions) {
  const db = yield* PrismaService;

  const actor = yield* db.actor.findUniqueOrThrow({
    where: {
      sourcePeerId_externalUserId: { sourcePeerId: peerId, externalUserId: sandboxMemberId },
    },
    select: { id: true, displayName: true, externalWorkspaceName: true },
  });

  return { ...actor, identity: externalIdentity(actor.id) };
});
