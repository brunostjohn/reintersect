import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { connectorResourceRefDetails } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { circleChatClientMutators, postClientMutators } from "#mutations/index";

const ARTICLE = {
  provider: "Web",
  externalRef: "web:https://example.com/articles/launch-brief",
  url: "https://example.com/articles/launch-brief",
} as const;

const sendUnfiledShare = Effect.fn("test.sendUnfiledShare")(function* () {
  const db = yield* PrismaService;
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(ARTICLE.url),
    },
    ctx: BRUNO_CTX,
  });
  yield* db.connectorResource.upsert({
    where: {
      organizationId_externalRef: {
        organizationId: REINTERSECT_ORG_ID,
        externalRef: ARTICLE.externalRef,
      },
    },
    create: {
      organizationId: REINTERSECT_ORG_ID,
      provider: ARTICLE.provider,
      externalRef: ARTICLE.externalRef,
      url: ARTICLE.url,
      title: "Launch brief",
      description: "",
      details: connectorResourceRefDetails(ARTICLE),
    },
    update: {},
  });
  yield* db.referenceOccurrence.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: ARTICLE.provider,
      externalRef: ARTICLE.externalRef,
      sourceKind: "reply",
      sourceId: id,
      replyId: id,
      teamId: ALL_HANDS_TEAM_ID,
      authorMemberId: BRUNO_MEMBER_ID,
      form: "link",
      position: 0,
    },
  });

  return id;
});

const shareOf = Effect.fn("test.shareOf")(function* (messageId: string) {
  const db = yield* PrismaService;

  return yield* db.referenceOccurrence.findMany({
    where: { replyId: messageId },
    select: { postId: true, teamId: true },
  });
});

describe("[zero.server] link shares follow their message", () => {
  it.effect(
    "attaches a share to the conversation its message is filed into, and back to the chat on unfile",
    Effect.fn(
      function* () {
        const messageId = yield* sendUnfiledShare();
        const postId = createId();

        yield* runMutator(circleChatClientMutators.startConversation, {
          args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
          ctx: BRUNO_CTX,
        });

        expect(yield* shareOf(messageId)).toStrictEqual([{ postId, teamId: ALL_HANDS_TEAM_ID }]);

        yield* runMutator(circleChatClientMutators.moveMessages, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [messageId],
            toPostId: null,
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* shareOf(messageId)).toStrictEqual([
          { postId: null, teamId: ALL_HANDS_TEAM_ID },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the shares of a deleted conversation's messages in the chat",
    Effect.fn(
      function* () {
        const messageId = yield* sendUnfiledShare();
        const postId = createId();

        yield* runMutator(circleChatClientMutators.startConversation, {
          args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: BRUNO_CTX,
        });

        expect(yield* shareOf(messageId)).toStrictEqual([
          { postId: null, teamId: ALL_HANDS_TEAM_ID },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
