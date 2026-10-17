import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";
import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { brunoContext, createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { Audience, readableCircleWhere, ToolAudience } from "#ai/tools/audience";
import {
  minute,
  OUTSIDER_CONTEXT,
  seedCardConversation,
  seedChatMessage,
  seedToolCircle,
  TOOL_CIRCLE,
} from "#ai/tools/circleChatToolFixtures";
import {
  decodeIndexedSearchHits,
  makeSearchResultHydrator,
} from "#services/reintersectSearch/results";

const TEST_TIMEOUT = { timeout: 60_000 };

const CIRCLE_SELECT = { id: true, description: true, emoji: true, name: true, slug: true } as const;

const chatLink = (messageId: string) => `${appUrl}/circles/${TOOL_CIRCLE.slug}#chat-${messageId}`;

const messageHit = (id: string, text: string) => ({
  id,
  contentWithoutMarkdown: text,
  _federation: { indexUid: "comments", queriesPosition: 0, weightedRankingScore: 0.9 },
});

const fileHit = (id: string) => ({
  id,
  caption: "Discount table",
  _federation: { indexUid: "assets", queriesPosition: 0, weightedRankingScore: 0.8 },
});

const seedChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedToolCircle;
  yield* seedCardConversation({ id: "pricing", title: "Pricing page", lastMessageAt: minute(3) });
  yield* seedChatMessage({
    id: "unfiled",
    text: "What about an annual discount?",
    at: minute(1),
    authorId: FABIA_MEMBER_ID,
  });
  yield* seedChatMessage({
    id: "filed",
    text: "Annual discount at 20%",
    at: minute(2),
    postId: "pricing",
  });
  yield* seedChatMessage({
    id: "board",
    text: "Discount copy is in the doc",
    at: minute(3),
    postId: "pricing",
    inStream: false,
  });
  yield* db.fileUpload.create({
    data: {
      id: "discount-table",
      bucket: "attachments",
      fileName: "discount.png",
      fileSize: 24,
      memberId: FABIA_MEMBER_ID,
      mimeType: "image/png",
      objectUrl: `${REINTERSECT_ORG_ID}/discount.png`,
      status: "Uploaded",
      uploadLocation: "Comment",
      locationId: "unfiled",
    },
  });
});

interface SearchOptions {
  readonly subject: ReintersectSearchSubject;
  readonly circlesOf?: ReintersectSearchSubject;
}

const search = Effect.fn("test.searchChat")(function* ({
  subject,
  circlesOf = subject,
}: SearchOptions) {
  const db = yield* PrismaService;

  const readable = yield* readableCircleWhere(circlesOf);
  const circles = yield* db.team.findMany({
    where: { ...readable, id: TOOL_CIRCLE.id },
    select: CIRCLE_SELECT,
  });
  const hits = yield* decodeIndexedSearchHits([
    messageHit("unfiled", "What about an annual discount?"),
    messageHit("filed", "Annual discount at 20%"),
    messageHit("board", "Discount copy is in the doc"),
    fileHit("discount-table"),
  ]);

  return yield* makeSearchResultHydrator(db)({ appInstalls: [], circles, hits, subject });
});

describe("SearchReintersect over circle chat", () => {
  it.effect(
    "returns chat messages, filed or not, with chat links, and board replies as replies",
    () =>
      Effect.gen(function* () {
        yield* seedChat;

        const results = yield* search({ subject: brunoContext });

        expect(results).toEqual([
          {
            kind: "chatMessage",
            messageId: "unfiled",
            authorName: expect.stringContaining("Fabia"),
            circle: {
              emoji: TOOL_CIRCLE.emoji,
              id: TOOL_CIRCLE.id,
              name: TOOL_CIRCLE.name,
              slug: TOOL_CIRCLE.slug,
            },
            createdAt: minute(1),
            excerpt: "What about an annual discount?",
            link: chatLink("unfiled"),
          },
          expect.objectContaining({
            kind: "chatMessage",
            messageId: "filed",
            conversationId: "pricing",
            conversationTitle: "Pricing page",
            link: chatLink("filed"),
          }),
          expect.objectContaining({
            kind: "reply",
            id: "board",
            conversationId: "pricing",
            url: `${appUrl}/circles/${TOOL_CIRCLE.slug}/conversation/pricing#reply-board`,
          }),
          expect.objectContaining({
            kind: "file",
            id: "discount-table",
            messageId: "unfiled",
            source: "reply",
            circle: expect.objectContaining({ id: TOOL_CIRCLE.id }),
            url: chatLink("unfiled"),
          }),
        ]);
        expect(results[3]).not.toHaveProperty("conversationId");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses chat hits from a circle the caller cannot read, even when the circle is passed in",
    () =>
      Effect.gen(function* () {
        yield* seedChat;

        const results = yield* search({ subject: OUTSIDER_CONTEXT, circlesOf: brunoContext });

        expect(results).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "keeps chat and file hits out of a circle agent turn scoped to other circles",
    () =>
      Effect.gen(function* () {
        yield* seedChat;

        const results = yield* search({ subject: brunoContext }).pipe(
          Effect.provideService(
            ToolAudience,
            Audience.Circle({
              circleId: "another-circle",
              allowedCircleIds: ["another-circle"],
              sourcePostId: "another-post",
              sourceReplyId: Option.none(),
            }),
          ),
        );

        expect(results).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
