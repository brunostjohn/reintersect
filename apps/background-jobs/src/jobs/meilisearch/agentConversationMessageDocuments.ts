import type { Prisma } from "@reintersect/database";
import type { AgentMessagesIndexDocument } from "@reintersect/effect/types";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { assistantTextInclude } from "@reintersect/database/agentTranscript/prisma";
import { AGENT_MESSAGE_DOCUMENT_ID_PREFIX } from "@reintersect/effect/services";
import { Array, Effect, Option, pipe } from "effect";
import { assistantMessageText, messageAssetText, userMessageText } from "./agentMessageText";
import { assetTextField } from "./assetText";

export const AGENT_CONVERSATION_READERSHIP_SELECT = {
  id: true,
  memberId: true,
  organizationId: true,
  sharedWithCircles: { select: { teamId: true } },
  sharedWithMembers: { select: { memberId: true } },
  title: true,
} as const;

export const AGENT_USER_MESSAGE_SELECT = {
  authorId: true,
  content: true,
  createdAt: true,
  id: true,
} as const;

export const AGENT_ASSISTANT_MESSAGE_SELECT = {
  createdAt: true,
  id: true,
  ...assistantTextInclude,
} as const;

export interface ConversationReadership {
  readonly memberId: string;
  readonly sharedWithMembers: ReadonlyArray<{ readonly memberId: string }>;
}

export interface AgentMessageReadership extends ConversationReadership {
  readonly id: string;
  readonly organizationId: string;
  readonly sharedWithCircles: ReadonlyArray<{ readonly teamId: string }>;
  readonly title: string | null;
}

export type AgentUserMessage = Prisma.MemberAgentConversationUserMessageGetPayload<{
  select: typeof AGENT_USER_MESSAGE_SELECT;
}>;

export type AgentAssistantMessage = Prisma.MemberAgentConversationAssistantMessageGetPayload<{
  select: typeof AGENT_ASSISTANT_MESSAGE_SELECT;
}>;

export const agentMessageDocumentId = (messageId: string) =>
  `${AGENT_MESSAGE_DOCUMENT_ID_PREFIX.agent}${messageId}`;

export const readershipMemberIds = (conversation: ConversationReadership) =>
  Array.dedupe([
    conversation.memberId,
    ...Array.map(conversation.sharedWithMembers, ({ memberId }) => memberId),
  ]);

interface AgentMessageDocumentOptions {
  readonly assetText: string;
  readonly authorMemberId: string | null;
  readonly conversation: AgentMessageReadership;
  readonly createdAt: Date;
  readonly messageId: string;
  readonly role: "person" | "agent";
  readonly text: string;
}

const agentMessageDocument = ({
  assetText,
  authorMemberId,
  conversation,
  createdAt,
  messageId,
  role,
  text,
}: AgentMessageDocumentOptions) =>
  pipe(
    Option.liftPredicate(text, (value) => value.length > 0),
    Option.map(
      (value): AgentMessagesIndexDocument => ({
        id: agentMessageDocumentId(messageId),
        orgId: conversation.organizationId,
        conversationKind: "agent",
        conversationId: conversation.id,
        memberIds: readershipMemberIds(conversation),
        circleIds: Array.map(conversation.sharedWithCircles, ({ teamId }) => teamId),
        authorMemberId,
        role,
        text: value,
        createdAt: Math.floor(createdAt.getTime() / 1000),
        title: conversation.title ?? "",
        parentReplyId: null,
        ...assetTextField(assetText),
      }),
    ),
  );

interface BuildUserMessageDocumentOptions {
  readonly conversation: AgentMessageReadership;
  readonly message: AgentUserMessage;
}

export const buildUserMessageDocument = Effect.fn("meilisearch.buildAgentUserMessageDocument")(
  function* ({ conversation, message }: BuildUserMessageDocumentOptions) {
    const content = message.content as JSONContent;
    const text = yield* userMessageText(content);

    return agentMessageDocument({
      assetText: messageAssetText({ content }),
      authorMemberId: message.authorId,
      conversation,
      createdAt: message.createdAt,
      messageId: message.id,
      role: "person",
      text,
    });
  },
);

interface BuildAssistantMessageDocumentOptions {
  readonly conversation: AgentMessageReadership;
  readonly message: AgentAssistantMessage;
}

export const buildAssistantMessageDocument = ({
  conversation,
  message,
}: BuildAssistantMessageDocumentOptions) =>
  agentMessageDocument({
    assetText: "",
    authorMemberId: null,
    conversation,
    createdAt: message.createdAt,
    messageId: message.id,
    role: "agent",
    text: assistantMessageText(message),
  });

export interface AgentConversationMessages extends AgentMessageReadership {
  readonly assistantMessages: ReadonlyArray<AgentAssistantMessage>;
  readonly userMessages: ReadonlyArray<AgentUserMessage>;
}

export const conversationMessageDocuments = (row: AgentConversationMessages) =>
  Effect.gen(function* () {
    const userDocuments = yield* Effect.forEach(row.userMessages, (message) =>
      buildUserMessageDocument({ conversation: row, message }),
    );
    const assistantDocuments = Array.map(row.assistantMessages, (message) =>
      buildAssistantMessageDocument({ conversation: row, message }),
    );

    return Array.getSomes([...userDocuments, ...assistantDocuments]);
  });

export const loadAgentConversationMessageDocuments = Effect.fn(
  "meilisearch.loadAgentConversationMessageDocuments",
)(function* (conversationId: string) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation
    .findUnique({
      select: {
        ...AGENT_CONVERSATION_READERSHIP_SELECT,
        assistantMessages: { select: AGENT_ASSISTANT_MESSAGE_SELECT },
        deletedAt: true,
        userMessages: { select: AGENT_USER_MESSAGE_SELECT },
      },
      where: { id: conversationId },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.map(Option.filter(({ deletedAt }) => deletedAt === null)),
    );

  return yield* Option.match(conversation, {
    onNone: () => Effect.succeed(Array.empty<AgentMessagesIndexDocument>()),
    onSome: conversationMessageDocuments,
  });
});
