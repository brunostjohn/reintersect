import type { PublicLinkKind } from "@reintersect/effect/types";
import type { PaginationDir } from "#helpers/index";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  AUSTIN_CTX,
  at,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { postQueries } from "#queries/posts";
import { publicLinkQueries } from "#queries/publicLinks";

interface SeedLinkOptions {
  kind: PublicLinkKind;
  createdById: string;
  createdAt: Date;
  snapshotAt?: Date;
  token?: string;
  teamId?: string;
  postId?: string;
  agentConversationId?: string;
  passportMemberId?: string;
}

const settledToken = () => createId().padEnd(43, "x");

const seedLink = Effect.fn("test.seedPublicLink")(function* (options: SeedLinkOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.publicLink.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      token: settledToken(),
      title: `Link ${id}`,
      snapshotAt: options.createdAt,
      ...options,
    },
  });

  return id;
});

interface SeedSharedRecapOptions {
  teamId: string;
  postId: string;
  recapSharedById: string;
  shared: boolean;
  sharedAt?: Date;
}

const seedSharedRecap = Effect.fn("test.seedSharedRecap")(function* ({
  teamId,
  postId,
  recapSharedById,
  shared,
  sharedAt = at(1),
}: SeedSharedRecapOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.call.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      shareToken: id,
      roomName: `call_${id}`,
      recapShareToken: shared ? createId() : null,
      recapSharedAt: shared ? sharedAt : null,
      recapSharedById,
    },
  });

  return id;
});

const sandboxContext = Effect.fn("test.sandboxContext")(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID };
});

describe("publicLinks.forSource", () => {
  it.effect(
    "returns the post or decision link to circle members only",
    Effect.fn(
      function* () {
        const postLinkId = yield* seedLink({
          kind: "post",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(1),
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        });
        const decisionLinkId = yield* seedLink({
          kind: "decision",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(2),
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        });
        yield* seedLink({
          kind: "post",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(3),
          teamId: FRENS_TEAM_ID,
          postId: testPostId(0),
        });
        const sandbox = yield* sandboxContext();

        const forPost = (kind: Exclude<PublicLinkKind, "agentChat">, ctx: typeof BRUNO_CTX) =>
          runZQL(
            publicLinkQueries.forSource.fn({
              args: { kind, sourceId: ALL_HANDS_DISCUSSION_POST_ID },
              ctx,
            }),
          );
        const forFrensPost = (ctx: typeof BRUNO_CTX) =>
          runZQL(
            publicLinkQueries.forSource.fn({
              args: { kind: "post", sourceId: testPostId(0) },
              ctx,
            }),
          );
        const post = yield* forPost("post", FABIA_CTX);
        const decision = yield* forPost("decision", FABIA_CTX);
        const otherWorkspace = yield* forPost("post", sandbox);
        const nonMember = yield* forFrensPost(FABIA_CTX);
        const member = yield* forFrensPost(BRUNO_CTX);
        const markedPost = yield* runZQL(
          postQueries.thisPost.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID },
            ctx: FABIA_CTX,
          }),
        );

        expect(post?.id).toBe(postLinkId);
        expect(post?.createdBy?.user?.id).toBe(BRUNO_USER_ID);
        expect(post?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(decision?.id).toBe(decisionLinkId);
        expect(nonMember).toBeUndefined();
        expect(member?.team?.id).toBe(FRENS_TEAM_ID);
        expect(otherWorkspace).toBeUndefined();
        expect(new Set(markedPost?.publicLinks.map(({ id }) => id))).toStrictEqual(
          new Set([postLinkId, decisionLinkId]),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("publicLinks.forChat", () => {
  it.effect(
    "returns the chat's link to the owner and to members and circles it is shared with",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
        });
        const circleSharedId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(2),
        });
        const unlinkedId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(3),
        });
        const linkId = yield* seedLink({
          kind: "agentChat",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(1),
          agentConversationId: conversationId,
        });
        const circleLinkId = yield* seedLink({
          kind: "agentChat",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(2),
          agentConversationId: circleSharedId,
        });
        yield* db.sharedCircleToMemberAgentConversation.create({
          data: {
            id: createId(),
            conversationId: circleSharedId,
            teamId: ALL_HANDS_TEAM_ID,
            permission: "read",
            grantedById: BRUNO_MEMBER_ID,
          },
        });

        const forChat = (id: string, ctx: typeof BRUNO_CTX) =>
          runZQL(publicLinkQueries.forChat.fn({ args: { conversationId: id }, ctx }));
        const owner = yield* forChat(conversationId, BRUNO_CTX);
        const unlinked = yield* forChat(unlinkedId, BRUNO_CTX);
        const unshared = yield* forChat(conversationId, FABIA_CTX);
        const circleReader = yield* forChat(circleSharedId, FABIA_CTX);
        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });
        const reader = yield* forChat(conversationId, FABIA_CTX);

        expect(owner?.id).toBe(conversationId);
        expect(owner?.publicLink?.id).toBe(linkId);
        expect(unlinked?.id).toBe(unlinkedId);
        expect(unlinked?.publicLink ?? null).toBeNull();
        expect(unshared).toBeUndefined();
        expect(circleReader?.publicLink?.id).toBe(circleLinkId);
        expect(reader?.publicLink?.id).toBe(linkId);
        expect(reader?.publicLink?.createdBy?.user?.id).toBe(BRUNO_USER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("publicLinks.forSource for a passport", () => {
  it.effect(
    "returns the passport link to its bearer only",
    Effect.fn(
      function* () {
        const linkId = yield* seedLink({
          kind: "passport",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(1),
          passportMemberId: BRUNO_MEMBER_ID,
        });
        yield* seedLink({
          kind: "passport",
          createdById: FABIA_MEMBER_ID,
          createdAt: at(2),
          passportMemberId: FABIA_MEMBER_ID,
        });

        const forPassport = (sourceId: string, ctx: typeof BRUNO_CTX) =>
          runZQL(publicLinkQueries.forSource.fn({ args: { kind: "passport", sourceId }, ctx }));
        const bearer = yield* forPassport(BRUNO_MEMBER_ID, BRUNO_CTX);
        const colleague = yield* forPassport(BRUNO_MEMBER_ID, FABIA_CTX);
        const admin = yield* forPassport(BRUNO_MEMBER_ID, AUSTIN_CTX);

        expect(bearer?.id).toBe(linkId);
        expect(bearer?.createdBy?.user?.id).toBe(BRUNO_USER_ID);
        expect(bearer?.team ?? null).toBeNull();
        expect(colleague).toBeUndefined();
        expect(admin).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

interface LinkStart {
  id: string;
  snapshotAt: number;
}

interface RecapStart {
  id: string;
  recapSharedAt: number;
}

describe("publicLinks.myLinks", () => {
  it.effect(
    "pages the caller's live links, newest snapshot first",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
        });
        const chatId = yield* seedLink({
          kind: "agentChat",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(1),
          agentConversationId: conversationId,
        });
        const olderId = yield* seedLink({
          kind: "post",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(2),
          teamId: FRENS_TEAM_ID,
          postId: testPostId(0),
        });
        const rotatedId = yield* seedLink({
          kind: "post",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(0),
          snapshotAt: at(5),
          teamId: FRENS_TEAM_ID,
          postId: testPostId(1),
        });
        const lostAccessId = yield* seedLink({
          kind: "post",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(4),
          teamId: FABIA_TEAM_ID,
          postId: testPostId(2),
        });
        const placeholderId = yield* seedLink({
          kind: "post",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(6),
          token: createId(),
          teamId: FRENS_TEAM_ID,
          postId: testPostId(3),
        });
        yield* seedLink({
          kind: "post",
          createdById: FABIA_MEMBER_ID,
          createdAt: at(7),
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        });

        const page = (dir: PaginationDir, start: LinkStart | null) =>
          runZQL(publicLinkQueries.myLinks.fn({ args: { limit: 2, dir, start }, ctx: BRUNO_CTX }));
        const single = (id: string, ctx: typeof BRUNO_CTX) =>
          runZQL(publicLinkQueries.myLink.fn({ args: { id }, ctx }));
        const olderStart = { id: olderId, snapshotAt: at(2).getTime() };
        const first = yield* page("backward", null);
        const second = yield* page("backward", olderStart);
        const towardNewest = yield* page("forward", olderStart);
        const own = yield* single(rotatedId, BRUNO_CTX);
        const hidden = yield* Effect.forEach([lostAccessId, placeholderId], (id) =>
          single(id, BRUNO_CTX),
        );
        const someoneElse = yield* single(rotatedId, FABIA_CTX);

        expect(first.map(({ id }) => id)).toStrictEqual([rotatedId, olderId]);
        expect(second.map(({ id }) => id)).toStrictEqual([chatId]);
        expect(towardNewest.map(({ id }) => id)).toStrictEqual([rotatedId]);
        expect(first[1]?.team?.id).toBe(FRENS_TEAM_ID);
        expect(first[1]?.createdBy?.user?.id).toBe(BRUNO_USER_ID);
        expect(second[0]?.team ?? null).toBeNull();
        expect(own?.id).toBe(rotatedId);
        expect(hidden).toStrictEqual([undefined, undefined]);
        expect(someoneElse).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("publicLinks.myLinks with a passport", () => {
  it.effect(
    "lists the caller's passport link beside their other links",
    Effect.fn(
      function* () {
        const passportId = yield* seedLink({
          kind: "passport",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(1),
          passportMemberId: BRUNO_MEMBER_ID,
        });
        const postId = yield* seedLink({
          kind: "post",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(2),
          teamId: FRENS_TEAM_ID,
          postId: testPostId(0),
        });
        yield* seedLink({
          kind: "passport",
          createdById: FABIA_MEMBER_ID,
          createdAt: at(3),
          passportMemberId: FABIA_MEMBER_ID,
        });

        const links = yield* runZQL(
          publicLinkQueries.myLinks.fn({
            args: { limit: 10, dir: "backward", start: null },
            ctx: BRUNO_CTX,
          }),
        );

        expect(links.map(({ id }) => id)).toStrictEqual([postId, passportId]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("publicLinks.workspaceLinks", () => {
  it.effect(
    "pages every live workspace link for admins and shows only circles they belong to",
    Effect.fn(
      function* () {
        const privateCircleId = yield* seedLink({
          kind: "post",
          createdById: BRUNO_MEMBER_ID,
          createdAt: at(1),
          teamId: BRUNO_TEAM_ID,
        });
        const sharedCircleId = yield* seedLink({
          kind: "post",
          createdById: FABIA_MEMBER_ID,
          createdAt: at(2),
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        });
        yield* seedLink({
          kind: "decision",
          createdById: FABIA_MEMBER_ID,
          createdAt: at(3),
          token: createId(),
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        });

        const page = (ctx: typeof BRUNO_CTX, start: LinkStart | null) =>
          runZQL(
            publicLinkQueries.workspaceLinks.fn({
              args: { limit: 1, dir: "backward", start },
              ctx,
            }),
          );
        const single = (ctx: typeof BRUNO_CTX) =>
          runZQL(publicLinkQueries.workspaceLink.fn({ args: { id: privateCircleId }, ctx }));
        const first = yield* page(AUSTIN_CTX, null);
        const second = yield* page(AUSTIN_CTX, {
          id: sharedCircleId,
          snapshotAt: at(2).getTime(),
        });
        const member = yield* page(FABIA_CTX, null);
        const adminSingle = yield* single(AUSTIN_CTX);
        const memberSingle = yield* single(FABIA_CTX);

        expect(first.map(({ id }) => id)).toStrictEqual([sharedCircleId]);
        expect(first[0]?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(first[0]?.createdBy?.user?.id).toBe(FABIA_CTX.userId);
        expect(second.map(({ id }) => id)).toStrictEqual([privateCircleId]);
        expect(second[0]?.team ?? null).toBeNull();
        expect(member).toStrictEqual([]);
        expect(adminSingle?.id).toBe(privateCircleId);
        expect(memberSingle).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("publicLinks.myRecaps", () => {
  it.effect(
    "pages recaps the caller shared in circles they can still read, newest share first",
    Effect.fn(
      function* () {
        const newerId = yield* seedSharedRecap({
          teamId: FRENS_TEAM_ID,
          postId: testPostId(0),
          recapSharedById: BRUNO_MEMBER_ID,
          shared: true,
          sharedAt: at(3),
        });
        const olderId = yield* seedSharedRecap({
          teamId: FRENS_TEAM_ID,
          postId: testPostId(2),
          recapSharedById: BRUNO_MEMBER_ID,
          shared: true,
          sharedAt: at(1),
        });
        yield* seedSharedRecap({
          teamId: FRENS_TEAM_ID,
          postId: testPostId(1),
          recapSharedById: BRUNO_MEMBER_ID,
          shared: false,
        });
        yield* seedSharedRecap({
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          recapSharedById: FABIA_MEMBER_ID,
          shared: true,
        });
        const lostAccessId = yield* seedSharedRecap({
          teamId: FABIA_TEAM_ID,
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          recapSharedById: BRUNO_MEMBER_ID,
          shared: true,
          sharedAt: at(5),
        });

        const page = (start: RecapStart | null) =>
          runZQL(
            publicLinkQueries.myRecaps.fn({
              args: { limit: 1, dir: "backward", start },
              ctx: BRUNO_CTX,
            }),
          );
        const single = (id: string) =>
          runZQL(publicLinkQueries.myRecap.fn({ args: { id }, ctx: BRUNO_CTX }));
        const first = yield* page(null);
        const second = yield* page({ id: newerId, recapSharedAt: at(3).getTime() });
        const last = yield* page({ id: olderId, recapSharedAt: at(1).getTime() });
        const own = yield* single(newerId);
        const lostAccess = yield* single(lostAccessId);

        expect(first.map(({ id }) => id)).toStrictEqual([newerId]);
        expect(first[0]?.team?.id).toBe(FRENS_TEAM_ID);
        expect(second.map(({ id }) => id)).toStrictEqual([olderId]);
        expect(last).toStrictEqual([]);
        expect(own?.id).toBe(newerId);
        expect(lostAccess).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
