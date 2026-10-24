import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, FABIA_USER_ID } from "@reintersect/database/seedIds";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import { seedChatConversation } from "#publicLinks/snapshot/chatTestFixtures";
import { seedChatConversationLink, seedChatMessageLink } from "./chatLinkFixtures";
import {
  createPublicLinksTestLayer,
  readPublicLinkJson,
  sendPublicLinkRequest,
} from "./testFixtures";

interface ItemWire {
  readonly _tag: string;
  readonly id: string;
}

const messageIds = (items: ReadonlyArray<ItemWire>) =>
  items.filter(({ _tag }) => _tag === "message").map(({ id }) => id);

describe("public link read endpoint for a chat message", () => {
  it.scoped(
    "serves the frozen message with its circle and sharer, then marks a deleted reply target",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, messageId, targetId, file } = yield* seedChatMessageLink();
      const before = yield* readPublicLinkJson(`/public-links/${token}`);

      yield* db.teamMessageBoardPostComment.delete({ where: { id: targetId } });

      const after = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(before.status).toBe(200);
      expect(before.body).toMatchObject({
        kind: "chatMessage",
        link: { title: "Thursday works" },
        circle: { name: "Launch partners", emoji: "🤝" },
        sharer: { id: FABIA_MEMBER_ID, kind: "member" },
        payload: {
          conversation: null,
          message: {
            id: messageId,
            author: { id: FABIA_MEMBER_ID },
            fileIds: [file.id],
            replyTo: { _tag: "message", messageId: targetId, author: { id: BRUNO_MEMBER_ID } },
          },
        },
      });
      expect(after.status).toBe(200);
      expect(after.body.payload.message.replyTo).toEqual({ _tag: "unavailable" });
      expect(JSON.stringify(after.body)).not.toContain("Can we ship on Thursday?");
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "answers 404 once the shared message is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, messageId } = yield* seedChatMessageLink();

      yield* db.teamMessageBoardPostComment.delete({ where: { id: messageId } });

      const { status } = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "records an open with the link's kind and shape",
    Effect.fn(function* () {
      const posthog = yield* PosthogTest;

      const { token, linkId } = yield* seedChatMessageLink();
      const opened = yield* sendPublicLinkRequest(`/public-links/${token}/open`, {
        method: "POST",
      });
      const opens = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "public_link_opened",
      );

      expect(opened.status).toBe(204);
      expect(opens).toHaveLength(1);
      expect(opens[0]).toMatchObject({
        distinctId: FABIA_USER_ID,
        properties: { link_kind: "chatMessage", link_shape: "whole", target_link_id: linkId },
      });
      expect(JSON.stringify(opens)).not.toContain(token);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});

describe("public link read endpoint for a chat conversation", () => {
  it.scoped(
    "serves the whole conversation and honours a message deleted after the share",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, postId, questionId, answerId, decisionId } =
        yield* seedChatConversationLink("whole");
      const before = yield* readPublicLinkJson(`/public-links/${token}`);

      yield* db.teamMessageBoardPostComment.delete({ where: { id: questionId } });

      const after = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(before.status).toBe(200);
      expect(before.body).toMatchObject({
        kind: "chatConversation",
        link: { title: "Pricing page" },
        circle: { name: "Launch partners", emoji: "🤝" },
        payload: {
          shape: "whole",
          card: {
            id: postId,
            messageCount: 2,
            decision: { id: decisionId },
            openQuestions: [{ messageId: questionId, text: "Who tells support?" }],
          },
        },
      });
      expect(messageIds(before.body.payload.items)).toEqual([questionId, answerId]);
      expect(before.body.payload.resources.quotes[`reply:${questionId}`]).toMatchObject({
        visible: true,
      });
      expect(after.status).toBe(200);
      expect(messageIds(after.body.payload.items)).toEqual([answerId]);
      expect(after.body.payload.items.find(({ id }: ItemWire) => id === answerId)).toMatchObject({
        replyTo: { _tag: "unavailable" },
      });
      expect(after.body.payload.card).toMatchObject({ messageCount: 1, openQuestions: [] });
      expect(after.body.payload.resources.quotes[`reply:${questionId}`]).toEqual({
        visible: false,
      });
      expect(after.body.payload.resources.decisions[decisionId].document.content).toMatchObject([
        { type: "paragraph" },
        { type: "blockquote" },
      ]);
      expect(JSON.stringify(after.body)).not.toContain("Who tells support");
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "drops a message moved to another conversation after the share, with its file",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, teamId, questionId, answerId, file } =
        yield* seedChatConversationLink("whole");
      const elsewhere = yield* seedChatConversation({
        teamId,
        title: "Support rota",
        createdAt: minutesAfterBase(6),
      });

      yield* db.teamMessageBoardPostComment.update({
        where: { id: answerId },
        data: { postId: elsewhere },
      });

      const { status, body } = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(status).toBe(200);
      expect(messageIds(body.payload.items)).toEqual([questionId]);
      expect(body.payload.card.messageCount).toBe(1);
      expect(body.payload.resources.files).toEqual({});
      expect(JSON.stringify(body)).not.toContain("I will");
      expect(JSON.stringify(body)).not.toContain(file.id);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "serves only the outcome, without a deleted question or a Decision that was removed",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, postId, questionId, decisionId } = yield* seedChatConversationLink("outcome");
      const before = yield* readPublicLinkJson(`/public-links/${token}`);

      yield* db.teamMessageBoardPostComment.delete({ where: { id: questionId } });
      yield* db.teamMessageBoardPost.update({
        where: { id: postId },
        data: { currentDecisionId: null },
      });

      const after = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(before.status).toBe(200);
      expect(Object.keys(before.body.payload).sort()).toEqual(["card", "resources", "shape"]);
      expect(before.body.payload).toMatchObject({
        shape: "outcome",
        card: {
          agreed: { statement: "Ship on Thursday.", by: [{ id: BRUNO_MEMBER_ID }] },
          decision: { id: decisionId },
          openQuestions: [{ messageId: questionId, text: "Who tells support?" }],
        },
      });
      expect(before.body.payload.resources.decisions[decisionId]).toMatchObject({
        title: "Ship on Thursday",
        document: { content: [{ type: "paragraph" }, { type: "quote" }] },
      });
      expect(JSON.stringify(before.body)).not.toContain("salary bands");
      expect(JSON.stringify(before.body)).not.toContain("I will");
      expect(after.status).toBe(200);
      expect(after.body.payload.card).toMatchObject({ decision: null, openQuestions: [] });
      expect(after.body.payload.resources.decisions).toEqual({});
      expect(JSON.stringify(after.body)).not.toContain("Who tells support?");
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "keeps the outcome's Decision but drops its quote of a message deleted after the share",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, questionId, decisionId } = yield* seedChatConversationLink("outcome");

      yield* db.teamMessageBoardPostComment.delete({ where: { id: questionId } });

      const { status, body } = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(status).toBe(200);
      expect(body.payload.card).toMatchObject({
        decision: { id: decisionId },
        openQuestions: [],
      });
      expect(body.payload.resources.decisions[decisionId].document.content).toMatchObject([
        { type: "paragraph" },
        { type: "blockquote" },
      ]);
      expect(body.payload.resources.quotes[`reply:${questionId}`]).toEqual({ visible: false });
      expect(JSON.stringify(body)).not.toContain("Who tells support");
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "reads a snapshot stored before engaged as engaged and keeps a stored false",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, linkId } = yield* seedChatConversationLink("outcome");
      const { payload } = yield* db.publicLinkSnapshot.findUniqueOrThrow({
        where: { publicLinkId: linkId },
        select: { payload: true },
      });
      const storeEngaged = (engaged: boolean | undefined) =>
        db.publicLinkSnapshot.update({
          where: { publicLinkId: linkId },
          data: {
            payload: JSON.parse(
              JSON.stringify(payload, (key, value) => (key === "engaged" ? engaged : value)),
            ),
          },
        });

      yield* storeEngaged(undefined);

      const before = yield* readPublicLinkJson(`/public-links/${token}`);

      yield* storeEngaged(false);

      const after = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(JSON.stringify(payload)).toContain('"engaged":true');
      expect(before.status).toBe(200);
      expect(before.body.payload.card.status).toMatchObject({ phase: "decided", engaged: true });
      expect(after.status).toBe(200);
      expect(after.body.payload.card.status).toMatchObject({ phase: "decided", engaged: false });
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "answers 404 once the sharer leaves the circle",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, teamId } = yield* seedChatConversationLink("outcome");

      yield* db.teamMember.deleteMany({ where: { teamId, memberId: FABIA_MEMBER_ID } });

      const { status } = yield* readPublicLinkJson(`/public-links/${token}`);

      expect(status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
