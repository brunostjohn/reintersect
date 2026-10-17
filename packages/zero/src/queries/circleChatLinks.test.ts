import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { connectorResourceRefDetails } from "@reintersect/effect/schema";
import { Array, Effect } from "effect";
import { createAllDbsLayer, runZQL, validParagraphContent } from "#__test__/index";
import { circleChatQueries } from "#queries/circleChat";
import { circleChatLinkQueries } from "#queries/circleChatLinks";

interface LinkCtx {
  memberId: string;
  orgId: string;
  userId: string;
}

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const SHARED_AT = Date.UTC(2026, 9, 12, 9, 0);

const ARTICLE = {
  provider: "Web",
  externalRef: "web:https://example.com/articles/launch-brief",
  url: "https://example.com/articles/launch-brief",
} as const;

const CONVERSATION_MENTION = {
  provider: "Reintersect",
  externalRef: "reintersect:post:launch-retro",
  url: "https://app.reintersect.com/circles/all-hands/conversations/launch-retro",
} as const;

const POST_ID = "links-conversation";

interface SeedShareOptions {
  readonly label: string;
  readonly teamId: string | null;
  readonly postId: string | null;
  readonly link: typeof ARTICLE | typeof CONVERSATION_MENTION;
  readonly minutes: number;
}

const seedResources = Effect.fn("test.seedResources")(function* () {
  const db = yield* PrismaService;

  yield* db.connectorResource.createMany({
    data: Array.map([ARTICLE, CONVERSATION_MENTION], (link) => ({
      organizationId: REINTERSECT_ORG_ID,
      provider: link.provider,
      externalRef: link.externalRef,
      url: link.url,
      title: link.externalRef,
      description: "",
      details: connectorResourceRefDetails(link),
    })),
    skipDuplicates: true,
  });
});

const seedConversation = Effect.fn("test.seedConversation")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: validParagraphContent,
      content: validParagraphContent,
      fromChat: true,
    },
  });
  yield* db.conversationCard.create({
    data: { id: POST_ID, teamId: ALL_HANDS_TEAM_ID, titleText: "Launch brief" },
  });
});

const seedShare = Effect.fn("test.seedShare")(function* ({
  label,
  teamId,
  postId,
  link,
  minutes,
}: SeedShareOptions) {
  const db = yield* PrismaService;

  const messageId = `${label}-message`;
  const createdAt = new Date(SHARED_AT + minutes * 60_000);

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: messageId,
      teamId,
      postId,
      filing: postId === null ? "pending" : "machine",
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
      createdAt,
    },
  });
  yield* db.referenceOccurrence.create({
    data: {
      id: `${label}-share`,
      organizationId: REINTERSECT_ORG_ID,
      provider: link.provider,
      externalRef: link.externalRef,
      sourceKind: "reply",
      sourceId: messageId,
      replyId: messageId,
      postId,
      teamId,
      authorMemberId: BRUNO_MEMBER_ID,
      form: "link",
      position: 0,
      createdAt,
    },
  });

  return messageId;
});

const linksFor = (ctx: LinkCtx, teamId: string, search?: string) =>
  runZQL(
    circleChatLinkQueries.links.fn({
      args: {
        teamId,
        ...(search === undefined ? {} : { search }),
        dir: "backward",
        limit: 60,
        start: null,
      },
      ctx,
    }),
  );

const sandboxContextFor = Effect.fn("test.sandboxContextFor")(function* (userId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId };
});

describe("circleChatLinks.links", () => {
  it.effect(
    "lists each link a circle shared once, at its newest share, with every share behind it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedResources();
        yield* seedConversation();

        const unfiled = yield* seedShare({
          label: "unfiled",
          teamId: ALL_HANDS_TEAM_ID,
          postId: null,
          link: ARTICLE,
          minutes: 1,
        });
        const filed = yield* seedShare({
          label: "filed",
          teamId: ALL_HANDS_TEAM_ID,
          postId: POST_ID,
          link: ARTICLE,
          minutes: 2,
        });

        yield* seedShare({
          label: "mention",
          teamId: ALL_HANDS_TEAM_ID,
          postId: null,
          link: CONVERSATION_MENTION,
          minutes: 3,
        });
        yield* seedShare({
          label: "elsewhere",
          teamId: FRENS_TEAM_ID,
          postId: null,
          link: ARTICLE,
          minutes: 4,
        });
        yield* db.referenceContext.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: POST_ID,
            commentId: filed,
            hostKey: filed,
            provider: ARTICLE.provider,
            externalRef: ARTICLE.externalRef,
            status: "ready",
            line: "The launch date moved, so the brief needs the new timeline.",
          },
        });

        const links = yield* linksFor(fabiaCtx, ALL_HANDS_TEAM_ID);

        const earlier = links[0]?.resource?.occurrences.find(({ replyId }) => replyId === unfiled);

        expect(Array.map(links, ({ replyId }) => replyId)).toStrictEqual([filed]);
        expect(links[0]?.postId).toBe(POST_ID);
        expect(links[0]?.post).not.toHaveProperty("card");
        expect(
          (yield* runZQL(
            circleChatQueries.streamCard.fn({
              args: { teamId: ALL_HANDS_TEAM_ID, postId: POST_ID },
              ctx: fabiaCtx,
            }),
          ))?.titleText,
        ).toBe("Launch brief");
        expect(links[0]?.reply?.referenceContexts.map(({ line }) => line)).toStrictEqual([
          "The launch date moved, so the brief needs the new timeline.",
        ]);
        expect(links[0]?.resource?.url).toBe(ARTICLE.url);
        expect(earlier?.post ?? null).toBeNull();
        expect(earlier?.reply?.author?.member?.id).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing to non-members, other workspaces or members who left",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedResources();
        yield* seedShare({
          label: "private",
          teamId: FRENS_TEAM_ID,
          postId: null,
          link: ARTICLE,
          minutes: 1,
        });

        const sandboxCtx = yield* sandboxContextFor(BRUNO_USER_ID);
        const member = yield* linksFor(brunoCtx, FRENS_TEAM_ID);
        const outsider = yield* linksFor(fabiaCtx, FRENS_TEAM_ID);
        const otherWorkspace = yield* linksFor(sandboxCtx, FRENS_TEAM_ID);

        yield* db.teamMember.updateMany({
          where: { teamId: FRENS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          data: { disabled: true },
        });

        const left = yield* linksFor(brunoCtx, FRENS_TEAM_ID);

        expect(member).toHaveLength(1);
        expect(outsider).toStrictEqual([]);
        expect(otherWorkspace).toStrictEqual([]);
        expect(left).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "searches titles and URLs and carries every share of the link in the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedResources();
        yield* seedConversation();
        yield* db.connectorResource.update({
          where: {
            organizationId_externalRef: {
              organizationId: REINTERSECT_ORG_ID,
              externalRef: ARTICLE.externalRef,
            },
          },
          data: { title: "Launch brief from marketing" },
        });

        const unfiled = yield* seedShare({
          label: "unfiled",
          teamId: ALL_HANDS_TEAM_ID,
          postId: null,
          link: ARTICLE,
          minutes: 1,
        });
        const filed = yield* seedShare({
          label: "filed",
          teamId: ALL_HANDS_TEAM_ID,
          postId: POST_ID,
          link: ARTICLE,
          minutes: 2,
        });

        yield* seedShare({
          label: "elsewhere",
          teamId: FRENS_TEAM_ID,
          postId: null,
          link: ARTICLE,
          minutes: 3,
        });

        const byTitle = yield* linksFor(fabiaCtx, ALL_HANDS_TEAM_ID, "MARKETING");
        const byUrl = yield* linksFor(fabiaCtx, ALL_HANDS_TEAM_ID, "example.com/articles");
        const missed = yield* linksFor(fabiaCtx, ALL_HANDS_TEAM_ID, "zebra");
        const one = yield* runZQL(
          circleChatLinkQueries.link.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, id: "unfiled-share" },
            ctx: fabiaCtx,
          }),
        );

        expect(Array.map(byTitle, ({ replyId }) => replyId)).toStrictEqual([filed]);
        expect(Array.map(byUrl, ({ replyId }) => replyId)).toStrictEqual([filed]);
        expect(missed).toStrictEqual([]);
        expect(byTitle[0]?.resource?.occurrences.map(({ id }) => id)).toStrictEqual([
          "filed-share",
          "unfiled-share",
        ]);
        expect(byTitle[0]?.resource?.occurrences[0]?.post?.author?.member?.id).toBe(
          BRUNO_MEMBER_ID,
        );
        expect(one?.replyId).toBe(unfiled);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "moves a link back to its previous share when the newest one is deleted",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedResources();
        yield* seedConversation();

        const unfiled = yield* seedShare({
          label: "unfiled",
          teamId: ALL_HANDS_TEAM_ID,
          postId: null,
          link: ARTICLE,
          minutes: 1,
        });

        yield* seedShare({
          label: "filed",
          teamId: ALL_HANDS_TEAM_ID,
          postId: POST_ID,
          link: ARTICLE,
          minutes: 2,
        });
        yield* db.referenceOccurrence.delete({ where: { id: "filed-share" } });

        const links = yield* linksFor(fabiaCtx, ALL_HANDS_TEAM_ID);

        expect(Array.map(links, ({ replyId }) => replyId)).toStrictEqual([unfiled]);
        expect(links[0]?.resource?.occurrences.map(({ id }) => id)).toStrictEqual([
          "unfiled-share",
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
