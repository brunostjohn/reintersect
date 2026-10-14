import type { JSONContent } from "@tiptap/core";
import type { ExecutionLedgerEntry } from "#ai/executionResources";
import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import { getConversationPermalink, singleLineText } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { executionLedgerEntries, loadExecutionResources } from "#ai/executionResources";
import { messageWindow, rawMessageId } from "#ai/tools/conversationAccess";
import { cardTitle } from "#ai/tools/conversationCard";
import {
  ConversationNotFoundError,
  isChatMessage,
  REPLY_SELECT,
  resolveReply,
} from "#ai/tools/conversationReplies";
import { formatConversationAuthor, withSafeToolFailure } from "#ai/tools/lib";
import {
  messageTitleText,
  postBodyText,
  safeMessageText,
} from "#jobs/meilisearch/agentMessageText";
import {
  postMessageDocumentId,
  replyMessageDocumentId,
} from "#jobs/meilisearch/postMessageDocuments";
import { appendPollResults, loadPollResults } from "#polls/results";
import { activeCircleWhere } from "#services/reintersectSearch/access";

const CONVERSATION_ID_MIN_LENGTH = 24;

const ACTOR_AUTHOR_SELECT = { select: ACTOR_IDENTITY_SELECT } satisfies Prisma.ActorDefaultArgs;

export interface ConversationWindowOptions {
  readonly aroundMessageId?: string;
  readonly conversationId: string;
  readonly limit: number;
}

interface MessageIndexEntry {
  readonly createdAt: Date;
  readonly id: string;
}

export const aroundIndexOf = (
  entries: ReadonlyArray<MessageIndexEntry>,
  aroundMessageId: string | undefined,
) =>
  Option.flatMap(Option.fromNullable(aroundMessageId), (value) =>
    Array.findFirstIndex(entries, ({ id }) => id === rawMessageId(value)),
  );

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

export const postWindow = Effect.fn("ai.ReadConversation.postWindow")(function* ({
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
        fromChat: true,
        id: true,
        team: { select: { id: true, slug: true } },
        title: true,
        aiGeneratedTitle: true,
        card: { select: { titleText: true } },
      },
    }),
  ).pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) {
    const guidance = notFoundGuidance(conversationId);

    return yield* new ConversationNotFoundError({ conversationId, guidance, message: guidance });
  }

  const post = found.value;
  const opening = post.fromChat ? [] : [{ createdAt: post.createdAt, id: post.id }];
  const entries = [...opening, ...post.comments];
  const { end, hasEarlier, hasLater, start } = messageWindow({
    aroundIndex: aroundIndexOf(entries, aroundMessageId),
    limit,
    total: entries.length,
  });
  const shown = entries.slice(start, end);
  const showsOpening = Array.some(shown, ({ id }) => id === post.id);
  const replyIds = Array.filterMap(shown, ({ id }) =>
    id === post.id ? Option.none() : Option.some(id),
  );

  const replyRows = yield* withSafeToolFailure(
    db.teamMessageBoardPostComment.findMany({
      where: { id: { in: replyIds } },
      select: REPLY_SELECT,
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
    documents: [...(showsOpening ? [post] : []), ...replyRows].map(({ id, content }) => ({
      id,
      content: content as JSONContent,
    })),
  }).pipe(withSafeToolFailure);
  const [title, body, replies] = yield* withSafeToolFailure(
    Effect.all([
      Option.match(Option.flatMap(Option.fromNullable(post.card), cardTitle), {
        onSome: (text) => Effect.succeed(safeMessageText(text)),
        onNone: () =>
          messageTitleText({
            title: post.title as JSONContent,
            aiGeneratedTitle: post.aiGeneratedTitle,
          }),
      }),
      showsOpening
        ? Effect.map(postBodyText(post.content as JSONContent), (text) => [
            {
              messageId: postMessageDocumentId(post.id),
              role: "person" as const,
              authorName: formatConversationAuthor(post.author),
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
            circleId: post.team.id,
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
            ...(isChatMessage(reply) && { url: resolved.url }),
            ...(resolved.replyTo && {
              replyTo: { ...resolved.replyTo, excerpt: safeMessageText(resolved.replyTo.excerpt) },
            }),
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
