import type { EffectToolFn } from "@reintersect/effect/ai";
import type { JSONContent } from "@tiptap/core";
import { Tool } from "@effect/ai";
import { type Prisma, PrismaService } from "@reintersect/database";
import { assistantTextInclude } from "@reintersect/database/agentTranscript/prisma";
import { InvocationStatus } from "@reintersect/effect/ai";
import { getAgentConversationPermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, Order, Schema } from "effect";
import { EXECUTION_LEDGER_KINDS } from "#ai/executionResources";
import { callWindow } from "#ai/tools/callWindow";
import { agentConversationAccessWhere, messageWindow } from "#ai/tools/conversationAccess";
import { ConversationNotFoundError } from "#ai/tools/conversationReplies";
import {
  EntityId,
  formatDisplayName,
  ToolExecutionFailedError,
  withSafeToolFailure,
} from "#ai/tools/lib";
import {
  aroundIndexOf,
  type ConversationWindowOptions,
  postWindow,
} from "#ai/tools/readConversationPost";
import { agentMessageDocumentId } from "#jobs/meilisearch/agentConversationMessageDocuments";
import { assistantMessageText, userMessageText } from "#jobs/meilisearch/agentMessageText";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 40;

const MEMBER_AUTHOR_SELECT = {
  select: { user: { select: { firstName: true, lastName: true, name: true } } },
} satisfies Prisma.MemberDefaultArgs;

export const ReadConversation = Tool.make("ReadConversation", {
  description:
    "Open an earlier conversation and read a window of its messages with their dates. Pass the conversationId from a SearchConversations hit, and aroundMessageId to centre the window on the matching message; leave it out to read the latest messages. A call returns what each person said and wrote in its chat, in order, with a link to its recap. Use it before you say what was decided or asked before, so you quote what was actually said. A Reintersect conversation also returns the resources bound to it, the pull requests, issues, notes, and other conversations it is connected to, each with what it is, the status Reintersect last read, the relationship that connected them, and gone true when the provider no longer serves it. A message from the circle chat carries its link and the message it answers inline. It only reads.",
  parameters: {
    conversationId: Schema.propertySignature(EntityId).annotations({
      description: "The conversationId carried on a SearchConversations hit.",
    }),
    aroundMessageId: Schema.optional(EntityId).annotations({
      description:
        "The messageId of a SearchConversations hit, to centre the window on that message. Leave it out to read the latest messages.",
    }),
    limit: Schema.optional(Schema.Int.pipe(Schema.between(1, MAX_LIMIT))).annotations({
      description: `How many messages to return, 1 to ${MAX_LIMIT}. Defaults to ${DEFAULT_LIMIT}.`,
    }),
  },
  success: Schema.Struct({
    conversationId: Schema.String,
    kind: Schema.Literal("agent", "post", "call"),
    title: Schema.String,
    permalink: Schema.String,
    messages: Schema.Array(
      Schema.Struct({
        messageId: Schema.String,
        role: Schema.Literal("person", "agent"),
        authorName: Schema.NullOr(Schema.String),
        createdAt: Schema.Date,
        text: Schema.String,
        url: Schema.optional(Schema.String).annotations({
          description:
            "A link to a circle chat message; read around it with ReadCircleChat. Only chat messages carry one.",
        }),
        replyTo: Schema.optional(
          Schema.Struct({
            messageId: Schema.String,
            authorName: Schema.NullOr(Schema.String),
            excerpt: Schema.String,
          }),
        ).annotations({ description: "The chat message this one answers inline." }),
      }),
    ),
    hasEarlier: Schema.Boolean,
    hasLater: Schema.Boolean,
    resources: Schema.optional(
      Schema.Array(
        Schema.Struct({
          kind: Schema.Literal(...EXECUTION_LEDGER_KINDS),
          provider: Schema.NullOr(Schema.String),
          title: Schema.String,
          url: Schema.NullOr(Schema.String),
          state: Schema.NullOr(Schema.String),
          status: Schema.NullOr(Schema.String),
          gone: Schema.Boolean,
          author: Schema.NullOr(Schema.String),
          description: Schema.NullOr(Schema.String),
          relationship: Schema.Literal(
            "linked",
            "links here",
            "commented",
            "related",
            "mentions",
            "mentioned in",
          ),
          reason: Schema.NullOr(Schema.String),
        }),
      ),
    ),
  }),
  failure: Schema.Union(ConversationNotFoundError, ToolExecutionFailedError),
  dependencies: [CurrentUser, PrismaService],
})
  .annotate(Tool.Title, "Read Conversation")
  .annotate(InvocationStatus, {
    invoking: "Reading a conversation",
    invoked: "Read a conversation",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

interface MessageIndexEntry {
  readonly createdAt: Date;
  readonly id: string;
}

const byIndexEntry = Order.combine(
  Order.mapInput(Order.Date, ({ createdAt }: MessageIndexEntry) => createdAt),
  Order.mapInput(Order.string, ({ id }: MessageIndexEntry) => id),
);

const agentWindow = Effect.fn("ai.ReadConversation.agentWindow")(function* ({
  aroundMessageId,
  conversationId,
  limit,
}: ConversationWindowOptions) {
  const user = yield* CurrentUser;
  const db = yield* PrismaService;

  const found = yield* withSafeToolFailure(
    db.memberAgentConversation.findFirst({
      where: { id: conversationId, ...agentConversationAccessWhere(user) },
      select: {
        id: true,
        title: true,
        assistantMessages: { select: { createdAt: true, id: true } },
        userMessages: { select: { createdAt: true, id: true } },
      },
    }),
  ).pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return Option.none();

  const conversation = found.value;
  const entries = Array.sort(
    [...conversation.userMessages, ...conversation.assistantMessages],
    byIndexEntry,
  );
  const { end, hasEarlier, hasLater, start } = messageWindow({
    aroundIndex: aroundIndexOf(entries, aroundMessageId),
    limit,
    total: entries.length,
  });
  const page = entries.slice(start, end);
  const pageIds = Array.map(page, ({ id }) => id);

  const [userRows, assistantRows] = yield* withSafeToolFailure(
    Effect.all(
      [
        db.memberAgentConversationUserMessage.findMany({
          where: { id: { in: pageIds } },
          select: { author: MEMBER_AUTHOR_SELECT, content: true, createdAt: true, id: true },
        }),
        db.memberAgentConversationAssistantMessage.findMany({
          where: { id: { in: pageIds } },
          select: { createdAt: true, id: true, ...assistantTextInclude },
        }),
      ],
      { concurrency: 2 },
    ),
  );
  const fromPerson = yield* withSafeToolFailure(
    Effect.forEach(userRows, (row) =>
      Effect.map(userMessageText(row.content as JSONContent), (text) => ({
        messageId: agentMessageDocumentId(row.id),
        role: "person" as const,
        authorName: formatDisplayName(row.author.user),
        createdAt: row.createdAt,
        text,
      })),
    ),
  );
  const fromAgent = Array.map(assistantRows, (row) => ({
    messageId: agentMessageDocumentId(row.id),
    role: "agent" as const,
    authorName: null,
    createdAt: row.createdAt,
    text: assistantMessageText(row),
  }));
  const rendered = HashMap.fromIterable(
    Array.map([...fromPerson, ...fromAgent], (message) => [message.messageId, message] as const),
  );

  return Option.some({
    conversationId: conversation.id,
    kind: "agent" as const,
    title: conversation.title ?? "",
    permalink: getAgentConversationPermalink({ origin: appUrl, conversationId: conversation.id }),
    messages: Array.filterMap(page, ({ id }) => HashMap.get(rendered, agentMessageDocumentId(id))),
    hasEarlier,
    hasLater,
  });
});

export const ReadConversationLive = Effect.fn("ai.ReadConversationLive")(function* ({
  aroundMessageId,
  conversationId,
  limit,
}: Tool.Parameters<typeof ReadConversation>): EffectToolFn<typeof ReadConversation> {
  const options = { aroundMessageId, conversationId, limit: limit ?? DEFAULT_LIMIT };

  const agent = yield* agentWindow(options);

  if (Option.isSome(agent)) return agent.value;

  const call = yield* callWindow(options);

  return yield* Option.match(call, {
    onNone: () => postWindow(options),
    onSome: Effect.succeed,
  });
});
