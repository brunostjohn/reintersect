import type { EffectToolFn } from "@reintersect/effect/ai";
import type { JSONContent } from "@tiptap/core";
import type { ExecutionLedgerEntry } from "#ai/executionResources";
import { Tool } from "@effect/ai";
import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import { assistantTextInclude } from "@reintersect/database/agentTranscript/prisma";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  getAgentConversationPermalink,
  getConversationPermalink,
  singleLineText,
} from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, Order, Schema } from "effect";
import {
  EXECUTION_LEDGER_KINDS,
  executionLedgerEntries,
  loadExecutionResources,
} from "#ai/executionResources";
import { callWindow } from "#ai/tools/callWindow";
import {
  agentConversationAccessWhere,
  messageWindow,
  rawMessageId,
} from "#ai/tools/conversationAccess";
import { ConversationNotFoundError, resolveReply } from "#ai/tools/conversationReplies";
import {
  EntityId,
  formatActorName,
  formatDisplayName,
  ToolExecutionFailedError,
  withSafeToolFailure,
} from "#ai/tools/lib";
import { agentMessageDocumentId } from "#jobs/meilisearch/agentConversationMessageDocuments";
import {
  assistantMessageText,
  messageTitleText,
  postBodyText,
  safeMessageText,
  userMessageText,
} from "#jobs/meilisearch/agentMessageText";
import {
  postMessageDocumentId,
  replyMessageDocumentId,
} from "#jobs/meilisearch/postMessageDocuments";
import { appendPollResults, loadPollResults } from "#polls/results";
import { activeCircleWhere } from "#services/reintersectSearch/access";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 40;
const CONVERSATION_ID_MIN_LENGTH = 24;

const ACTOR_AUTHOR_SELECT = { select: ACTOR_IDENTITY_SELECT } satisfies Prisma.ActorDefaultArgs;

const MEMBER_AUTHOR_SELECT = {
  select: { user: { select: { firstName: true, lastName: true, name: true } } },
} satisfies Prisma.MemberDefaultArgs;

export const ReadConversation = Tool.make("ReadConversation", {
  description:
    "Open an earlier conversation and read a window of its messages with their dates. Pass the conversationId from a SearchConversations hit, and aroundMessageId to centre the window on the matching message; leave it out to read the latest messages. A call returns what each person said and wrote in its chat, in order, with a link to its recap. Use it before you say what was decided or asked before, so you quote what was actually said. A Reintersect conversation also returns the resources bound to it, the pull requests, issues, notes, and other conversations it is connected to, each with what it is, the status Reintersect last read, the relationship that connected them, and gone true when the provider no longer serves it. It only reads.",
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

const ledgerDescription = (value: string | null) => {
  const text = singleLineText(value);

  return text === "" ? null : text;
};

const oneLineLedger = (entries: ReadonlyArray<ExecutionLedgerEntry>) =>
  Array.map(entries, (entry) => ({ ...entry, description: ledgerDescription(entry.description) }));

const notFoundGuidance = (conversationId: string) =>
  conversationId.length < CONVERSATION_ID_MIN_LENGTH
    ? `Conversation id ${conversationId} is only ${conversationId.length} characters, so it looks cut short. Pass the whole conversationId exactly as the SearchConversations hit gave it.`
    : `No agent chat, call, or Circle conversation you can read has the id ${conversationId}. ReadConversation opens all three, so pass the conversationId from a SearchConversations hit, not a messageId.`;

interface MessageIndexEntry {
  readonly createdAt: Date;
  readonly id: string;
}

const byIndexEntry = Order.combine(
  Order.mapInput(Order.Date, ({ createdAt }: MessageIndexEntry) => createdAt),
  Order.mapInput(Order.string, ({ id }: MessageIndexEntry) => id),
);

const aroundIndexOf = (
  entries: ReadonlyArray<MessageIndexEntry>,
  aroundMessageId: string | undefined,
) =>
  Option.flatMap(Option.fromNullable(aroundMessageId), (value) =>
    Array.findFirstIndex(entries, ({ id }) => id === rawMessageId(value)),
  );

interface ConversationWindowOptions {
  readonly aroundMessageId?: string;
  readonly conversationId: string;
  readonly limit: number;
}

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

const postWindow = Effect.fn("ai.ReadConversation.postWindow")(function* ({
  aroundMessageId,
  conversationId,
  limit,
}: ConversationWindowOptions) {
  const user = yield* CurrentUser;
  const db = yield* PrismaService;

  const found = yield* withSafeToolFailure(
    db.teamMessageBoardPost.findFirst({
      where: { id: conversationId, team: activeCircleWhere(user) },
      select: {
        author: ACTOR_AUTHOR_SELECT,
        comments: {
          select: { createdAt: true, id: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
        content: true,
        createdAt: true,
        id: true,
        team: { select: { slug: true } },
        title: true,
      },
    }),
  ).pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) {
    const guidance = notFoundGuidance(conversationId);

    return yield* new ConversationNotFoundError({ conversationId, guidance, message: guidance });
  }

  const post = found.value;
  const entries = [{ createdAt: post.createdAt, id: post.id }, ...post.comments];
  const { end, hasEarlier, hasLater, start } = messageWindow({
    aroundIndex: aroundIndexOf(entries, aroundMessageId),
    limit,
    total: entries.length,
  });
  const replyIds = Array.map(entries.slice(Math.max(start, 1), end), ({ id }) => id);

  const replyRows = yield* withSafeToolFailure(
    db.teamMessageBoardPostComment.findMany({
      where: { id: { in: replyIds } },
      select: {
        author: ACTOR_AUTHOR_SELECT,
        content: true,
        createdAt: true,
        id: true,
        repliesToId: true,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  );
  const ledger = yield* loadExecutionResources({ postId: post.id, user }).pipe(
    Effect.map((resources) => oneLineLedger(executionLedgerEntries(resources))),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not read the conversation's resource ledger", cause).pipe(
        Effect.as<ReadonlyArray<ExecutionLedgerEntry>>([]),
      ),
    ),
  );
  const pollResults = yield* loadPollResults({
    postId: post.id,
    documents: [...(start === 0 ? [post] : []), ...replyRows].map(({ id, content }) => ({
      id,
      content: content as JSONContent,
    })),
  }).pipe(withSafeToolFailure);
  const [title, body, replies] = yield* withSafeToolFailure(
    Effect.all([
      messageTitleText(post.title as JSONContent),
      start === 0
        ? Effect.map(postBodyText(post.content as JSONContent), (text) => [
            {
              messageId: postMessageDocumentId(post.id),
              role: "person" as const,
              authorName: formatActorName(post.author),
              createdAt: post.createdAt,
              text: appendPollResults(
                text,
                pollResults.filter(({ messageId }) => messageId === post.id),
              ),
            },
          ])
        : Effect.succeed([]),
      Effect.forEach(replyRows, (reply) =>
        Effect.map(
          resolveReply({
            postId: post.id,
            reply,
            teamSlug: post.team.slug,
          }),
          (resolved) => ({
            messageId: replyMessageDocumentId(resolved.id),
            role: "person" as const,
            authorName: resolved.authorName,
            createdAt: resolved.createdAt,
            text: appendPollResults(
              safeMessageText(resolved.content),
              pollResults.filter(({ messageId }) => messageId === reply.id),
            ),
          }),
        ),
      ),
    ]),
  );

  return {
    conversationId: post.id,
    kind: "post" as const,
    title,
    permalink: getConversationPermalink({
      origin: appUrl,
      postId: post.id,
      teamSlug: post.team.slug,
    }),
    messages: [...body, ...replies],
    hasEarlier,
    hasLater,
    ...(ledger.length === 0 ? {} : { resources: ledger }),
  };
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
