import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import { Array, Effect } from "effect";

export const ACCESS_TEST_TIMEOUT = { timeout: 60_000 };

export const PUBLIC_CIRCLE_ID = "stories-access-public";

export const PUBLIC_POSTS_CIRCLE_ID = "stories-access-public-posts";

export const EVERYONE_PRIVATE_CIRCLE_ID = "stories-access-everyone";

export const PRIVATE_CIRCLE_ID = "stories-access-private";

export const SOLO_CIRCLE_ID = "stories-access-solo";

export const EXTERNAL_CIRCLE_ID = "stories-access-external";

export const CONNECTED_CIRCLE_ID = "stories-access-connected";

export const EMPTY_CIRCLE_ID = "stories-access-empty";

export const TIE_A_CIRCLE_ID = "stories-access-tie-a";

export const TIE_B_CIRCLE_ID = "stories-access-tie-b";

export const PRIVATE_CHAT_ID = "stories-access-chat-private";

export const CIRCLE_CHAT_ID = "stories-access-chat-circle";

export const PUBLIC_CHAT_ID = "stories-access-chat-public";

export const TIED_CHAT_ID = "stories-access-chat-tied";

export const EMPTY_SHARE_CHAT_ID = "stories-access-chat-empty-share";

export const DELETED_CHAT_ID = "stories-access-chat-deleted";

const EVERYONE = [BRUNO_MEMBER_ID, FABIA_MEMBER_ID, AUSTIN_MEMBER_ID];

const BRUNO_AND_FABIA = [BRUNO_MEMBER_ID, FABIA_MEMBER_ID];

const CIRCLES = [
  { id: PUBLIC_CIRCLE_ID, visibility: "public", external: false, kind: "chat", members: EVERYONE },
  {
    id: PUBLIC_POSTS_CIRCLE_ID,
    visibility: "public",
    external: false,
    kind: "posts",
    members: EVERYONE,
  },
  {
    id: EVERYONE_PRIVATE_CIRCLE_ID,
    visibility: "private",
    external: false,
    kind: "chat",
    members: EVERYONE,
  },
  {
    id: PRIVATE_CIRCLE_ID,
    visibility: "private",
    external: false,
    kind: "chat",
    members: BRUNO_AND_FABIA,
  },
  {
    id: SOLO_CIRCLE_ID,
    visibility: "private",
    external: false,
    kind: "chat",
    members: [BRUNO_MEMBER_ID],
  },
  {
    id: EXTERNAL_CIRCLE_ID,
    visibility: "public",
    external: true,
    kind: "chat",
    members: BRUNO_AND_FABIA,
  },
  {
    id: CONNECTED_CIRCLE_ID,
    visibility: "public",
    external: false,
    kind: "chat",
    members: BRUNO_AND_FABIA,
  },
  { id: EMPTY_CIRCLE_ID, visibility: "private", external: false, kind: "chat", members: [] },
  {
    id: TIE_A_CIRCLE_ID,
    visibility: "private",
    external: false,
    kind: "chat",
    members: [FABIA_MEMBER_ID],
  },
  {
    id: TIE_B_CIRCLE_ID,
    visibility: "private",
    external: false,
    kind: "chat",
    members: [AUSTIN_MEMBER_ID],
  },
] as const;

const CHATS = [
  {
    id: PRIVATE_CHAT_ID,
    owner: BRUNO_MEMBER_ID,
    memberShares: [FABIA_MEMBER_ID],
    circleShares: [],
    deleted: false,
  },
  {
    id: CIRCLE_CHAT_ID,
    owner: FABIA_MEMBER_ID,
    memberShares: [],
    circleShares: [PRIVATE_CIRCLE_ID, SOLO_CIRCLE_ID],
    deleted: false,
  },
  {
    id: PUBLIC_CHAT_ID,
    owner: AUSTIN_MEMBER_ID,
    memberShares: [],
    circleShares: [PRIVATE_CIRCLE_ID, PUBLIC_CIRCLE_ID],
    deleted: false,
  },
  {
    id: TIED_CHAT_ID,
    owner: BRUNO_MEMBER_ID,
    memberShares: [],
    circleShares: [TIE_B_CIRCLE_ID, TIE_A_CIRCLE_ID],
    deleted: false,
  },
  {
    id: EMPTY_SHARE_CHAT_ID,
    owner: BRUNO_MEMBER_ID,
    memberShares: [],
    circleShares: [EMPTY_CIRCLE_ID],
    deleted: false,
  },
  {
    id: DELETED_CHAT_ID,
    owner: BRUNO_MEMBER_ID,
    memberShares: [],
    circleShares: [PUBLIC_CIRCLE_ID],
    deleted: true,
  },
] as const;

const DELETED_AT = new Date("2026-10-20T09:00:00.000Z");

export const seedAccessWorld = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.createMany({
    data: Array.map(CIRCLES, ({ id, visibility, external, kind }) => ({
      id,
      emoji: "🧪",
      name: id,
      slug: id,
      orgId: REINTERSECT_ORG_ID,
      visibility,
      external,
      kind,
    })),
  });
  yield* ensureTeamHeadMany(Array.map(CIRCLES, ({ id }) => id));
  yield* db.teamMember.createMany({
    data: Array.flatMap(CIRCLES, ({ id, members }) =>
      Array.map(members, (memberId) => ({ teamId: id, memberId, role: "member" as const })),
    ),
  });

  const connection = yield* db.teamConnection.create({ data: { status: "active" } });
  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "slack",
      role: "peer",
      status: "active",
      displayName: "Slack",
      teamId: CONNECTED_CIRCLE_ID,
    },
  });

  yield* Effect.forEach(CHATS, ({ id, owner, memberShares, circleShares, deleted }) =>
    db.memberAgentConversation.create({
      data: {
        id,
        memberId: owner,
        organizationId: REINTERSECT_ORG_ID,
        deletedAt: deleted ? DELETED_AT : null,
        sharedWithMembers: {
          create: Array.map(memberShares, (memberId) => ({
            memberId,
            permission: "read" as const,
          })),
        },
        sharedWithCircles: {
          create: Array.map(circleShares, (teamId, index) => ({
            teamId,
            permission: index === 0 ? ("read" as const) : ("readWrite" as const),
          })),
        },
      },
    }),
  );
});

export const deactivateMember = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.member.update({ where: { id: memberId }, data: { deactivated: true } }),
  );

interface MembershipOptions {
  readonly memberId: string;
  readonly teamId: string;
}

export const disableMembership = ({ memberId, teamId }: MembershipOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMember.update({
      where: { teamId_memberId: { teamId, memberId } },
      data: { disabled: true },
    }),
  );
