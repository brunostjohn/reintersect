import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import type { KeyedConnection } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, type TeamRole } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { deriveConnectKey } from "@reintersect/effect/utils";
import { Array, Effect } from "effect";
import { Paid } from "#middleware/paid/definition";

interface PaidAsOptions {
  readonly memberId: string;
  readonly userId: string;
  readonly orgId: string;
  readonly orgName: string;
}

export const paidAs = ({ memberId, userId, orgId, orgName }: PaidAsOptions) =>
  new Paid({
    paid: true,
    org: { id: orgId, name: orgName },
    member: {
      id: memberId,
      role: "member",
      userId,
      organizationId: orgId,
      createdAt: new Date(0),
    },
    session: { userId, activeOrganizationId: orgId },
    user: { id: userId, email: `${userId}@example.com` },
  });

export const BRUNO_PAID = paidAs({
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  orgId: REINTERSECT_ORG_ID,
  orgName: "Reintersect",
});

export const FABIA_PAID = paidAs({
  memberId: FABIA_MEMBER_ID,
  userId: FABIA_USER_ID,
  orgId: REINTERSECT_ORG_ID,
  orgName: "Reintersect",
});

export const sandboxBrunoPaid = Effect.gen(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
  });

  return paidAs({
    memberId: member.id,
    userId: BRUNO_USER_ID,
    orgId: SANDBOX_ORG_ID,
    orgName: "Sandbox",
  });
});

interface SeedCircleMember {
  readonly memberId: string;
  readonly role: TeamRole;
}

interface SeedCircleOptions {
  readonly members: ReadonlyArray<SeedCircleMember>;
  readonly orgId: string;
  readonly external: boolean;
}

const seedCircle = ({ members, orgId, external }: SeedCircleOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const teamId = createId();

    yield* db.team.create({
      data: {
        id: teamId,
        name: "Launch partners",
        emoji: "🤝",
        slug: `launch-${teamId}`,
        orgId,
        external,
        teamMembers: {
          create: Array.map(members, ({ memberId, role }) => ({ memberId, role })),
        },
      },
    });

    return teamId;
  });

export const seedHostCircle = (
  members: ReadonlyArray<SeedCircleMember>,
  orgId: string = REINTERSECT_ORG_ID,
) => seedCircle({ members, orgId, external: true });

export const seedInternalCircle = (members: ReadonlyArray<SeedCircleMember>) =>
  seedCircle({ members, orgId: REINTERSECT_ORG_ID, external: false });

export const BRUNO_OWNER_FABIA_MEMBER = [
  { memberId: BRUNO_MEMBER_ID, role: "owner" },
  { memberId: FABIA_MEMBER_ID, role: "member" },
] as const;

export const seedHostConnection = (teamId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const connectionId = createId();
    const hostPeerId = createId();

    yield* db.teamConnection.create({
      data: {
        id: connectionId,
        status: "active",
        hostPeerId,
        secret: { create: { linkNonce: "nonce" } },
        peers: {
          create: {
            id: hostPeerId,
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
          },
        },
      },
    });

    return connectionId;
  });

export const readOnlyKey = ({ id, secret }: KeyedConnection) =>
  deriveConnectKey({ nonce: secret.linkNonce, connectionId: id });

interface SeedSlackPeerOptions {
  readonly connectionId: string;
  readonly status?: ConnectPeerStatus;
}

export const seedSlackPeer = ({ connectionId, status = "active" }: SeedSlackPeerOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const peerId = createId();

    yield* db.teamConnectionPeer.create({
      data: {
        id: peerId,
        connectionId,
        kind: "slack",
        role: "peer",
        status,
        displayName: "Rocicorp",
        chatChannelId: `C${peerId}`,
        chatChannelKind: "text",
      },
    });

    return peerId;
  });

export const seedReintersectPeer = (connectionId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const peerId = createId();

    yield* db.teamConnectionPeer.create({
      data: {
        id: peerId,
        connectionId,
        kind: "reintersect",
        role: "peer",
        status: "active",
        organizationId: SANDBOX_ORG_ID,
        displayName: "Sandbox",
      },
    });

    return peerId;
  });
