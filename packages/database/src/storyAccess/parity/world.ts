import { PrismaService } from "@reintersect/database/effect";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import { Array, Effect } from "effect";
import {
  STORY_PARITY_CHAT_ID,
  STORY_PARITY_CIRCLE_CHAT_ID,
  STORY_PARITY_ELSEWHERE_CHAT_ID,
  STORY_PARITY_ELSEWHERE_MEMBER_ID,
  STORY_PARITY_ELSEWHERE_USER_ID,
  STORY_PARITY_NAMELESS_MEMBER_ID,
  STORY_PARITY_NAMELESS_USER_ID,
  STORY_PARITY_PRIVATE_CIRCLE_ID,
  STORY_PARITY_PUBLIC_CHAT_ID,
  STORY_PARITY_PUBLIC_CIRCLE_ID,
} from "#storyAccess/parity/ids";
import { STORY_PARITY_STORIES } from "#storyAccess/parity/stories";

const PEOPLE = [
  {
    userId: STORY_PARITY_ELSEWHERE_USER_ID,
    memberId: STORY_PARITY_ELSEWHERE_MEMBER_ID,
    organizationId: SANDBOX_ORG_ID,
    name: "Elsewhere Reader",
    firstName: "Elsewhere",
    lastName: "Reader",
  },
  {
    userId: STORY_PARITY_NAMELESS_USER_ID,
    memberId: STORY_PARITY_NAMELESS_MEMBER_ID,
    organizationId: REINTERSECT_ORG_ID,
    name: "Nameless Reader",
    firstName: null,
    lastName: null,
  },
] as const;

const CIRCLES = [
  {
    id: STORY_PARITY_PRIVATE_CIRCLE_ID,
    visibility: "private",
    members: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID, BRUNO_RE_MEMBER_ID],
  },
  { id: STORY_PARITY_PUBLIC_CIRCLE_ID, visibility: "public", members: [BRUNO_MEMBER_ID] },
] as const;

const CHATS = [
  {
    id: STORY_PARITY_CHAT_ID,
    owner: BRUNO_MEMBER_ID,
    organizationId: REINTERSECT_ORG_ID,
    memberShares: [FABIA_MEMBER_ID, BRUNO_RE_MEMBER_ID],
    circleShares: [],
  },
  {
    id: STORY_PARITY_CIRCLE_CHAT_ID,
    owner: AUSTIN_MEMBER_ID,
    organizationId: REINTERSECT_ORG_ID,
    memberShares: [],
    circleShares: [STORY_PARITY_PRIVATE_CIRCLE_ID],
  },
  {
    id: STORY_PARITY_PUBLIC_CHAT_ID,
    owner: FABIA_MEMBER_ID,
    organizationId: REINTERSECT_ORG_ID,
    memberShares: [],
    circleShares: [STORY_PARITY_PUBLIC_CIRCLE_ID],
  },
  {
    id: STORY_PARITY_ELSEWHERE_CHAT_ID,
    owner: BRUNO_MEMBER_ID,
    organizationId: SANDBOX_ORG_ID,
    memberShares: [],
    circleShares: [],
  },
] as const;

export const seedStoryParityWorld = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* Effect.forEach(PEOPLE, ({ userId, memberId, organizationId, ...names }) =>
    Effect.andThen(
      db.user.create({
        data: { id: userId, ...names, email: `${userId}@reintersect.com`, emailVerified: true },
      }),
      db.member.create({ data: { id: memberId, organizationId, userId, role: "member" } }),
    ),
  );

  yield* db.team.createMany({
    data: Array.map(CIRCLES, ({ id, visibility }) => ({
      id,
      emoji: "🧪",
      name: id,
      slug: id,
      orgId: REINTERSECT_ORG_ID,
      visibility,
      external: false,
      kind: "chat" as const,
    })),
  });
  yield* ensureTeamHeadMany(Array.map(CIRCLES, ({ id }) => id));
  yield* db.teamMember.createMany({
    data: Array.flatMap(CIRCLES, ({ id, members }) =>
      Array.map(members, (memberId) => ({ teamId: id, memberId, role: "member" as const })),
    ),
  });

  yield* Effect.forEach(CHATS, ({ id, owner, organizationId, memberShares, circleShares }) =>
    db.memberAgentConversation.create({
      data: {
        id,
        memberId: owner,
        organizationId,
        sharedWithMembers: {
          create: Array.map(memberShares, (memberId) => ({
            memberId,
            permission: "read" as const,
          })),
        },
        sharedWithCircles: {
          create: Array.map(circleShares, (teamId) => ({ teamId, permission: "read" as const })),
        },
      },
    }),
  );

  yield* db.member.update({ where: { id: BRUNO_RE_MEMBER_ID }, data: { deactivated: true } });

  yield* Effect.forEach(STORY_PARITY_STORIES, ({ row, mergedIntoStoryId }) =>
    db.story.create({
      data: { ...row, createdByKind: "agent", title: row.id, mergedIntoStoryId },
    }),
  );
});
