import type { Prisma } from "@reintersect/database";
import type { AgentConversationsIndexDocument } from "@reintersect/effect/types";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
} from "@reintersect/database/turnState";
import { Array, Effect, Option, Order, pipe } from "effect";
import {
  AGENT_ASSISTANT_MESSAGE_SELECT,
  AGENT_CONVERSATION_READERSHIP_SELECT,
  AGENT_USER_MESSAGE_SELECT,
  conversationMessageDocuments,
  readershipMemberIds,
} from "./agentConversationMessageDocuments";
import { messageAssetText, userMessageText } from "./agentMessageText";
import { assetTextField } from "./assetText";

const UNTITLED_CONVERSATION = "Untitled conversation";

export const AGENT_CONVERSATION_DOCUMENT_SELECT = {
  ...AGENT_CONVERSATION_READERSHIP_SELECT,
  ...conversationTurnStateSelect,
  assistantMessages: { select: AGENT_ASSISTANT_MESSAGE_SELECT },
  conversationType: true,
  createdAt: true,
  deletedAt: true,
  purpose: true,
  updatedAt: true,
  userMessages: { select: AGENT_USER_MESSAGE_SELECT },
} as const;

export type AgentConversationRow = Prisma.MemberAgentConversationGetPayload<{
  select: typeof AGENT_CONVERSATION_DOCUMENT_SELECT;
}>;

const messageDocumentIds = Effect.fn("meilisearch.agentConversationMessageDocumentIds")(
  (row: AgentConversationRow) =>
    Effect.map(conversationMessageDocuments(row), (documents) =>
      Array.map(documents, ({ id }) => id),
    ),
);

const byCreatedAt = Order.mapInput(Order.number, ({ createdAt }: { readonly createdAt: Date }) =>
  createdAt.getTime(),
);

const firstUserMessageContent = (row: AgentConversationRow) =>
  pipe(
    Array.sort(row.userMessages, byCreatedAt),
    Array.head,
    Option.map(({ content }) => content as JSONContent),
  );

const toEpochSeconds = (value: Date) => Math.floor(value.getTime() / 1000);

export const buildAgentConversationDocument = Effect.fn(
  "meilisearch.buildAgentConversationDocument",
)(function* (row: AgentConversationRow) {
  const firstContent = firstUserMessageContent(row);
  const summary = yield* Option.match(firstContent, {
    onNone: () => Effect.succeed(""),
    onSome: (content) => userMessageText(content),
  });
  const messageIds = yield* messageDocumentIds(row);

  return {
    id: row.id,
    orgId: row.organizationId,
    ownerMemberId: row.memberId,
    title: row.title ?? UNTITLED_CONVERSATION,
    summary,
    memberIds: readershipMemberIds(row),
    circleIds: Array.map(row.sharedWithCircles, ({ teamId }) => teamId),
    messageIds,
    messageCount: conversationTurnState(row).messageCount,
    agentKind: row.conversationType,
    purpose: row.purpose,
    createdAt: toEpochSeconds(row.createdAt),
    updatedAt: toEpochSeconds(row.updatedAt),
    ...assetTextField(
      Option.match(firstContent, {
        onNone: () => "",
        onSome: (content) => messageAssetText({ content }),
      }),
    ),
  } satisfies AgentConversationsIndexDocument;
});

export const loadAgentConversationDocument = Effect.fn("meilisearch.loadAgentConversationDocument")(
  function* (conversationId: string) {
    const db = yield* PrismaService;

    const conversation = yield* db.memberAgentConversation
      .findUnique({ select: AGENT_CONVERSATION_DOCUMENT_SELECT, where: { id: conversationId } })
      .pipe(
        Effect.map(Option.fromNullable),
        Effect.map(Option.filter(({ deletedAt }) => deletedAt === null)),
      );

    return yield* Option.match(conversation, {
      onNone: () => Effect.succeedNone,
      onSome: (row) => buildAgentConversationDocument(row).pipe(Effect.asSome),
    });
  },
);
