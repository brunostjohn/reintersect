import type { PublicLinkShape } from "@reintersect/effect/types";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { generateShareToken } from "@reintersect/effect/calls";
import {
  PublicChatConversationPayloadSchema,
  PublicChatMessagePayloadSchema,
} from "@reintersect/effect/types";
import { seedDecision } from "@reintersect/zero/test";
import { Effect, Schema } from "effect";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import { buildChatConversationSnapshot } from "#publicLinks/snapshot/chatConversation";
import { buildChatMessageSnapshot } from "#publicLinks/snapshot/chatMessage";
import {
  documentOf,
  paragraph,
  replyQuote,
  seedChatConversation,
  seedChatMessage,
  seedMessageFile,
  text,
  uploadNode,
} from "#publicLinks/snapshot/chatTestFixtures";
import { writePublicLinkSnapshot } from "#publicLinks/snapshot/index";

export const seedChatMessageLink = Effect.fn("test.seedChatMessageLink")(function* () {
  const db = yield* PrismaService;

  const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
  const targetId = yield* seedChatMessage({
    teamId,
    authorId: BRUNO_MEMBER_ID,
    createdAt: minutesAfterBase(0),
    text: "Can we ship on Thursday?",
  });
  const messageId = yield* seedChatMessage({
    teamId,
    authorId: FABIA_MEMBER_ID,
    createdAt: minutesAfterBase(1),
    text: "Thursday works",
    replyToMessageId: targetId,
  });
  const file = yield* seedMessageFile({
    messageId,
    teamId,
    fileName: "plan.pdf",
    mimeType: "application/pdf",
  });

  yield* db.teamMessageBoardPostComment.update({
    where: { id: messageId },
    data: { content: documentOf(paragraph(text("Thursday works")), uploadNode("file", file.id)) },
  });

  const token = yield* generateShareToken;
  const link = yield* db.publicLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "chatMessage",
      shape: "whole",
      token,
      teamId,
      messageId,
      title: "Thursday works",
      createdById: FABIA_MEMBER_ID,
      snapshotAt: minutesAfterBase(5),
    },
  });
  const { payload, media } = yield* buildChatMessageSnapshot({ link, token });
  const json = yield* Schema.encode(Schema.parseJson(PublicChatMessagePayloadSchema))(payload);

  yield* writePublicLinkSnapshot({ publicLinkId: link.id, token, json, media });

  return { linkId: link.id, token, teamId, messageId, targetId, file };
});

export const seedChatConversationLink = Effect.fn("test.seedChatConversationLink")(function* (
  shape: PublicLinkShape = "outcome",
) {
  const db = yield* PrismaService;

  const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
  const postId = yield* seedChatConversation({
    teamId,
    title: "Pricing page",
    createdAt: minutesAfterBase(0),
  });
  const questionId = yield* seedChatMessage({
    teamId,
    postId,
    authorId: FABIA_MEMBER_ID,
    createdAt: minutesAfterBase(1),
    text: "Who tells support? The salary bands are in the sheet.",
  });
  const answerId = yield* seedChatMessage({
    teamId,
    postId,
    authorId: BRUNO_MEMBER_ID,
    createdAt: minutesAfterBase(2),
    text: "I will",
    replyToMessageId: questionId,
  });
  const file = yield* seedMessageFile({
    messageId: answerId,
    teamId,
    fileName: "pricing.pdf",
    mimeType: "application/pdf",
  });

  yield* db.teamMessageBoardPostComment.update({
    where: { id: answerId },
    data: {
      content: documentOf(
        paragraph(text("I will")),
        replyQuote(questionId, "Who tells support"),
        uploadNode("file", file.id),
      ),
    },
  });

  const decisionId = yield* seedDecision({
    postId,
    titleText: "Ship on Thursday",
    createdAt: minutesAfterBase(3),
  });

  yield* db.teamMessageBoardPostDecision.update({
    where: { id: decisionId },
    data: {
      document: documentOf(
        paragraph(text("Ship on Thursday.")),
        replyQuote(questionId, "Who tells support"),
      ),
    },
  });
  yield* db.conversationCard.update({
    where: { id: postId },
    data: {
      phase: "decided",
      engaged: true,
      agreedStatement: "Ship on Thursday.",
      agreedAt: minutesAfterBase(2),
      agreedMessageId: answerId,
      openQuestions: [{ messageId: questionId, askedBy: FABIA_MEMBER_ID, addressedTo: null }],
    },
  });

  const token = yield* generateShareToken;
  const link = yield* db.publicLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "chatConversation",
      shape,
      token,
      teamId,
      postId,
      decisionId,
      title: "Pricing page",
      createdById: FABIA_MEMBER_ID,
      snapshotAt: minutesAfterBase(5),
    },
  });
  const { payload, media } = yield* buildChatConversationSnapshot({ link, token });
  const json = yield* Schema.encode(Schema.parseJson(PublicChatConversationPayloadSchema))(payload);

  yield* writePublicLinkSnapshot({ publicLinkId: link.id, token, json, media });

  return { linkId: link.id, token, teamId, postId, questionId, answerId, decisionId, file };
});
