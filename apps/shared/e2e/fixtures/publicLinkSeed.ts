import type { Prisma } from "@reintersect/database/generatedClient";
import type { SeededPublicLink } from "$e2e/fixtures/publicLinkData";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Layer } from "effect";
import {
  PUBLIC_CHAT_ANSWER_AT,
  PUBLIC_CHAT_ANSWER_EVENT_ID,
  PUBLIC_CHAT_ANSWER_MARKDOWN,
  PUBLIC_CHAT_ANSWER_MESSAGE_ID,
  PUBLIC_CHAT_ID,
  PUBLIC_CHAT_LINK,
  PUBLIC_CHAT_PAYLOAD,
  PUBLIC_CHAT_PROMPT,
  PUBLIC_CHAT_PROMPT_AT,
  PUBLIC_CHAT_PROMPT_EVENT_ID,
  PUBLIC_CHAT_PROMPT_MESSAGE_ID,
  PUBLIC_CHAT_TITLE,
  PUBLIC_DECIDED_AT,
  PUBLIC_DECISION_ID,
  PUBLIC_DECISION_LINK,
  PUBLIC_DECISION_PAYLOAD,
  PUBLIC_DECISION_SUMMARY,
  PUBLIC_DECISION_TITLE,
  PUBLIC_LINKS,
  PUBLIC_POST_BODY,
  PUBLIC_POST_CREATED_AT,
  PUBLIC_POST_ID,
  PUBLIC_POST_LINK,
  PUBLIC_POST_PAYLOAD,
  PUBLIC_POST_TITLE,
  PUBLIC_REPLIES,
  PUBLIC_SNAPSHOT_AT,
  publicReplyAt,
  STOPPED_LINK,
} from "$e2e/fixtures/publicLinkData";

const DECISION_RUN_ID = `${PUBLIC_DECISION_ID}-run`;

const CHAT_TURN_COUNT = PUBLIC_CHAT_PAYLOAD.turns.length;

const clearPublicLinks = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.publicLink.deleteMany({
    where: {
      token: { in: [...Array.map(PUBLIC_LINKS, ({ token }) => token), STOPPED_LINK.token] },
    },
  });
  yield* db.teamMessageBoardPost.deleteMany({ where: { id: PUBLIC_POST_ID } });
  yield* db.memberAgentConversation.deleteMany({ where: { id: PUBLIC_CHAT_ID } });
});

const createDecidedPost = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: PUBLIC_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument(PUBLIC_POST_TITLE),
      content: textDocument(PUBLIC_POST_BODY),
      createdAt: PUBLIC_POST_CREATED_AT,
      updatedAt: PUBLIC_DECIDED_AT,
      counts: {
        create: {
          commentCount: PUBLIC_REPLIES.length,
          eventCount: PUBLIC_REPLIES.length,
          updatedAt: PUBLIC_DECIDED_AT,
        },
      },
    },
  });
  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.map(PUBLIC_REPLIES, ({ id, text }, index) => ({
      id,
      postId: PUBLIC_POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: textDocument(text),
      createdAt: publicReplyAt(index),
      updatedAt: publicReplyAt(index),
    })),
  });
  yield* db.teamMessageBoardPostDecisionRun.create({
    data: {
      id: DECISION_RUN_ID,
      postId: PUBLIC_POST_ID,
      requestedByMemberId: BRUNO_MEMBER_ID,
      commentCountAtResolve: PUBLIC_REPLIES.length,
      resultDecisionId: PUBLIC_DECISION_ID,
      status: "published",
      completedAt: PUBLIC_DECIDED_AT,
      createdAt: PUBLIC_DECIDED_AT,
      updatedAt: PUBLIC_DECIDED_AT,
    },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: PUBLIC_DECISION_ID,
      postId: PUBLIC_POST_ID,
      sourceRunId: DECISION_RUN_ID,
      titleText: PUBLIC_DECISION_TITLE,
      document: textDocument(PUBLIC_DECISION_SUMMARY),
      summaryText: PUBLIC_DECISION_SUMMARY,
      resolvedById: BRUNO_MEMBER_ID,
      createdAt: PUBLIC_DECIDED_AT,
      updatedAt: PUBLIC_DECIDED_AT,
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: PUBLIC_POST_ID },
    data: { currentDecisionId: PUBLIC_DECISION_ID, latestDecisionRunId: DECISION_RUN_ID },
  });
});

const createChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: PUBLIC_CHAT_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: PUBLIC_CHAT_TITLE,
      lastRespondedAt: PUBLIC_CHAT_ANSWER_AT,
      lastMessageAt: PUBLIC_CHAT_ANSWER_AT,
      createdAt: PUBLIC_CHAT_PROMPT_AT,
      updatedAt: PUBLIC_CHAT_ANSWER_AT,
      state: {
        create: {
          eventCount: CHAT_TURN_COUNT,
          messageCount: CHAT_TURN_COUNT,
          updatedAt: PUBLIC_CHAT_ANSWER_AT,
        },
      },
    },
  });
  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: PUBLIC_CHAT_PROMPT_MESSAGE_ID,
      conversationId: PUBLIC_CHAT_ID,
      authorId: BRUNO_MEMBER_ID,
      content: textDocument(PUBLIC_CHAT_PROMPT),
      createdAt: PUBLIC_CHAT_PROMPT_AT,
      updatedAt: PUBLIC_CHAT_PROMPT_AT,
    },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: PUBLIC_CHAT_ANSWER_MESSAGE_ID,
      conversationId: PUBLIC_CHAT_ID,
      triggeredById: BRUNO_MEMBER_ID,
      message: {
        id: PUBLIC_CHAT_ANSWER_MESSAGE_ID,
        role: "assistant",
        parts: [{ type: "text", text: PUBLIC_CHAT_ANSWER_MARKDOWN }],
      },
      completedAt: PUBLIC_CHAT_ANSWER_AT,
      createdAt: PUBLIC_CHAT_ANSWER_AT,
      updatedAt: PUBLIC_CHAT_ANSWER_AT,
    },
  });
  yield* db.memberAgentConversationEvent.createMany({
    data: [
      {
        id: PUBLIC_CHAT_PROMPT_EVENT_ID,
        conversationId: PUBLIC_CHAT_ID,
        sortPath: PUBLIC_CHAT_PROMPT_EVENT_ID,
        userMessageId: PUBLIC_CHAT_PROMPT_MESSAGE_ID,
      },
      {
        id: PUBLIC_CHAT_ANSWER_EVENT_ID,
        conversationId: PUBLIC_CHAT_ID,
        sortPath: PUBLIC_CHAT_ANSWER_EVENT_ID,
        assistantMessageId: PUBLIC_CHAT_ANSWER_MESSAGE_ID,
      },
    ],
  });
});

interface SeedLinkOptions {
  readonly link: SeededPublicLink;
  readonly payload: Prisma.InputJsonValue;
  readonly teamId?: string;
  readonly postId?: string;
  readonly decisionId?: string;
  readonly agentConversationId?: string;
  readonly includeReplies?: boolean;
  readonly sourceCountAtSnapshot?: number;
}

const createLink = Effect.fn("e2e.shared.seedPublicLinks.link")(function* ({
  link,
  payload,
  ...source
}: SeedLinkOptions) {
  const db = yield* PrismaService;

  yield* db.publicLink.create({
    data: {
      ...source,
      id: `e2e-share-public-link-${link.kind}`,
      kind: link.kind,
      token: link.token,
      title: link.heading,
      organizationId: REINTERSECT_ORG_ID,
      createdById: BRUNO_MEMBER_ID,
      snapshotAt: PUBLIC_SNAPSHOT_AT,
      createdAt: PUBLIC_SNAPSHOT_AT,
      snapshot: {
        create: { token: link.token, payload, media: [], createdAt: PUBLIC_SNAPSHOT_AT },
      },
    },
  });
});

const disconnect = Effect.flatMap(PrismaClientService, (client) =>
  Effect.promise(() => client.$disconnect()),
);

const SeedLayer = PrismaService.Default.pipe(Layer.provideMerge(LivePrismaLayer));

export const seedSharedPublicLinks = () =>
  Effect.runPromise(
    Effect.all(
      [
        clearPublicLinks,
        createDecidedPost,
        createChat,
        createLink({
          link: PUBLIC_POST_LINK,
          payload: PUBLIC_POST_PAYLOAD,
          teamId: ALL_HANDS_TEAM_ID,
          postId: PUBLIC_POST_ID,
          includeReplies: true,
          sourceCountAtSnapshot: PUBLIC_REPLIES.length,
        }),
        createLink({
          link: PUBLIC_DECISION_LINK,
          payload: PUBLIC_DECISION_PAYLOAD,
          teamId: ALL_HANDS_TEAM_ID,
          postId: PUBLIC_POST_ID,
          decisionId: PUBLIC_DECISION_ID,
        }),
        createLink({
          link: PUBLIC_CHAT_LINK,
          payload: PUBLIC_CHAT_PAYLOAD,
          agentConversationId: PUBLIC_CHAT_ID,
          sourceCountAtSnapshot: CHAT_TURN_COUNT,
        }),
      ],
      { discard: true },
    ).pipe(
      Effect.ensuring(disconnect),
      Effect.withSpan("e2e.shared.seedPublicLinks"),
      Effect.provide(SeedLayer),
    ),
  );
