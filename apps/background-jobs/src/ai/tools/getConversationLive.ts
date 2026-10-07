import type { Tool } from "@effect/ai";
import type { EffectToolFn } from "@reintersect/effect/ai";
import type { JSONContent } from "@tiptap/core";
import type { GetConversation } from "#ai/tools/getConversation";
import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, pipe } from "effect";
import { attachmentSummaries } from "#ai/tools/attachmentSummaries";
import { readableCircleWhere, sharedRepliesOnly } from "#ai/tools/audience";
import { agentConversationAccessWhere } from "#ai/tools/conversationAccess";
import {
  ConversationNotFoundError,
  InvalidConversationReplyCursorError,
  REPLY_SELECT,
  type ReplyRow,
  resolveReply,
} from "#ai/tools/conversationReplies";
import { formatActorName, formatDisplayName, withSafeToolFailure } from "#ai/tools/lib";
import { engageAppConversationOnAgentRead } from "#appStreams/engagement";
import { decisionDocumentText } from "#decisions/decisionText";
import { appendPollResults, loadPollResults } from "#polls/results";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";

const PAGE_SIZE = 20;

const conversationNotFound = Effect.fn("ai.GetConversation.notFound")(function* (
  conversationId: string,
) {
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;

  const agentChat = yield* withSafeToolFailure(
    db.memberAgentConversation.findFirst({
      where: { id: conversationId, ...agentConversationAccessWhere(currentUser) },
      select: { id: true },
    }),
  );
  const guidance =
    agentChat === null
      ? `Conversation ${conversationId} was not found or is not accessible. Use an id returned by SearchReintersect or GetConversations.`
      : `${conversationId} is an agent chat, not a circle conversation, so GetConversation can't open it. Read it with ReadConversation using the same conversationId. If you don't have ReadConversation, this chat isn't readable from here.`;

  return yield* new ConversationNotFoundError({ conversationId, guidance, message: guidance });
});

interface ReplyPageOptions {
  readonly circleWhere: Prisma.TeamWhereInput;
  readonly conversationId: string;
  readonly pageSize: number;
  readonly replyCursor: string | null | undefined;
  readonly replyScope: Prisma.TeamMessageBoardPostCommentWhereInput;
}

const replyPage = Effect.fn("ai.GetConversation.replyPage")(function* ({
  circleWhere,
  conversationId,
  pageSize,
  replyCursor,
  replyScope,
}: ReplyPageOptions) {
  const db = yield* PrismaService;

  const where = { postId: conversationId, post: { team: circleWhere }, ...replyScope };

  yield* pipe(
    replyCursor,
    Option.fromNullable,
    Option.match({
      onNone: () => Effect.void,
      onSome: (cursor) =>
        withSafeToolFailure(
          db.teamMessageBoardPostComment.findFirst({
            where: { id: cursor, ...where },
            select: { id: true },
          }),
        ).pipe(
          Effect.andThen(Option.fromNullable),
          Effect.asVoid,
          Effect.catchTag("NoSuchElementException", () => {
            const guidance =
              "The reply cursor is invalid for this conversation. Use nextReplyCursor from the previous page of this conversation.";

            return new InvalidConversationReplyCursorError({
              conversationId,
              cursor,
              guidance,
              message: guidance,
            });
          }),
        ),
    }),
  );

  const rows = yield* withSafeToolFailure(
    db.teamMessageBoardPostComment.findMany({
      where,
      select: REPLY_SELECT,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: pageSize + 1,
      cursor: replyCursor ? { id: replyCursor } : undefined,
    }),
  );

  return {
    hasMoreReplies: rows.length > pageSize,
    nextReplyCursor: rows.at(pageSize)?.id,
    pageRows: rows.slice(0, pageSize),
  };
});

export const GetConversationLive = Effect.fn("ai.GetConversationLive")(function* ({
  conversationId,
  includeReplies,
  replyCursor,
  replyLimit,
}: Tool.Parameters<typeof GetConversation>): EffectToolFn<typeof GetConversation> {
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;

  const circleWhere = yield* readableCircleWhere(currentUser);
  const sharedOnly = yield* sharedRepliesOnly;
  const replyScope = sharedOnly ? CONNECT_SHARED_REPLY_WHERE : {};
  const conversation = yield* withSafeToolFailure(
    db.teamMessageBoardPost.findUnique({
      where: {
        id: conversationId,
        team: circleWhere,
      },
      select: {
        id: true,
        title: true,
        content: true,
        createdAt: true,
        commentCount: true,
        appStreamId: true,
        promotedAt: true,
        engagedAt: true,
        author: { select: ACTOR_IDENTITY_SELECT },
        team: {
          select: {
            emoji: true,
            id: true,
            name: true,
            slug: true,
          },
        },
        currentDecision: {
          select: {
            id: true,
            titleText: true,
            summaryText: true,
            document: true,
            createdAt: true,
            resolvedBy: {
              select: {
                user: {
                  select: { firstName: true, lastName: true, name: true },
                },
              },
            },
          },
        },
      },
    }),
  ).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () => conversationNotFound(conversationId)),
  );

  const [title, content] = yield* withSafeToolFailure(
    Effect.all([
      convertToPlainText("title", conversation.title as JSONContent, { assetMarkers: true }),
      convertToPlainText("posts", conversation.content as JSONContent, { assetMarkers: true }),
    ]),
  );
  const conversationUrl = getConversationPermalink({
    origin: appUrl,
    postId: conversation.id,
    teamSlug: conversation.team.slug,
  });
  const decision = yield* pipe(
    conversation.currentDecision,
    Option.fromNullable,
    Option.match({
      onNone: () => Effect.succeed(null),
      onSome: (currentDecision) =>
        decisionDocumentText(currentDecision.document as JSONContent).pipe(
          Effect.map((decisionContent) => ({
            id: currentDecision.id,
            title: currentDecision.titleText,
            summary: currentDecision.summaryText,
            content: decisionContent,
            decidedAt: currentDecision.createdAt,
            resolvedByName: currentDecision.resolvedBy
              ? formatDisplayName(currentDecision.resolvedBy.user)
              : null,
            url: conversationUrl,
          })),
        ),
    }),
    withSafeToolFailure,
  );
  const replyCount = yield* Effect.if(sharedOnly, {
    onTrue: () =>
      withSafeToolFailure(
        db.teamMessageBoardPostComment.count({
          where: { postId: conversation.id, ...replyScope },
        }),
      ),
    onFalse: () => Effect.succeed(conversation.commentCount),
  });
  const result = {
    id: conversation.id,
    title,
    content,
    authorName: formatActorName(conversation.author),
    authorMemberId:
      conversation.author.kind === "member" ? (conversation.author.member?.id ?? null) : null,
    circle: conversation.team,
    createdAt: conversation.createdAt,
    replyCount,
    url: conversationUrl,
    decision,
  };

  const engage = pipe(
    conversation.appStreamId,
    Option.fromNullable,
    Option.filter(() => conversation.promotedAt === null && conversation.engagedAt === null),
    Option.match({
      onNone: () => Effect.void,
      onSome: (streamId) =>
        engageAppConversationOnAgentRead({ conversationId: conversation.id, streamId }).pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not record the app conversation engagement", {
              cause,
              conversationId: conversation.id,
            }),
          ),
        ),
    }),
  );

  const hydrate = (rows: ReadonlyArray<ReplyRow>) =>
    Effect.gen(function* () {
      const [attachments = [], ...replyAttachments] = yield* attachmentSummaries([
        { key: conversation.id, location: "Post", content: conversation.content as JSONContent },
        ...Array.map(rows, (reply) => ({
          key: reply.id,
          location: "Comment" as const,
          content: reply.content as JSONContent,
        })),
      ]);
      const pollResults = yield* loadPollResults({
        postId: conversation.id,
        documents: [conversation, ...rows].map(({ id, content: document }) => ({
          id,
          content: document as JSONContent,
        })),
      });
      const replies = yield* Effect.forEach(rows, (reply, index) =>
        resolveReply({
          attachments: replyAttachments[index] ?? [],
          pollResults: pollResults.filter(({ messageId }) => messageId === reply.id),
          postId: conversation.id,
          reply,
          teamSlug: conversation.team.slug,
        }),
      );

      return {
        attachments,
        replies,
        content: appendPollResults(
          result.content,
          pollResults.filter(({ messageId }) => messageId === conversation.id),
        ),
      };
    }).pipe(Effect.withSpan("ai.GetConversation.hydrateAttachments"), withSafeToolFailure);

  if (includeReplies === false) {
    const { attachments, content: hydratedContent } = yield* hydrate([]);

    yield* engage;

    return { ...result, attachments, content: hydratedContent };
  }

  const { hasMoreReplies, nextReplyCursor, pageRows } = yield* replyPage({
    circleWhere,
    conversationId,
    pageSize: replyLimit ?? PAGE_SIZE,
    replyCursor,
    replyScope,
  });
  const { attachments, replies, content: hydratedContent } = yield* hydrate(pageRows);

  yield* engage;

  return {
    ...result,
    content: hydratedContent,
    attachments,
    replies,
    hasMoreReplies,
    ...(hasMoreReplies && { nextReplyCursor }),
  };
});
