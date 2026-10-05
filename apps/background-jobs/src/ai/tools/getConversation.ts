import type { EffectToolFn } from "@reintersect/effect/ai";
import type { JSONContent } from "@tiptap/core";
import { Tool } from "@effect/ai";
import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { getConversationPermalink, getReplyPermalink } from "@reintersect/effect/schema";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { AttachmentSummary, attachmentSummaries } from "#ai/tools/attachmentSummaries";
import { readableCircleWhere, sharedRepliesOnly } from "#ai/tools/audience";
import {
  EntityId,
  formatActorName,
  formatDisplayName,
  ToolExecutionFailedError,
  withSafeToolFailure,
} from "#ai/tools/lib";
import { engageAppConversationOnAgentRead } from "#appStreams/engagement";
import { decisionDocumentText } from "#decisions/decisionText";
import { MemoryScheduling } from "#memory/scheduling";
import { appendPollResults, loadPollResults } from "#polls/results";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";

const PAGE_SIZE = 20;

export class ConversationNotFoundError extends Schema.TaggedError<ConversationNotFoundError>()(
  "ConversationNotFoundError",
  { conversationId: Schema.String, guidance: Schema.String, message: Schema.String },
) {}

export class InvalidConversationReplyCursorError extends Schema.TaggedError<InvalidConversationReplyCursorError>()(
  "InvalidConversationReplyCursorError",
  {
    conversationId: Schema.String,
    cursor: Schema.String,
    guidance: Schema.String,
    message: Schema.String,
  },
) {}

const Reply = Schema.Struct({
  id: Schema.String,
  parentReplyId: Schema.NullOr(Schema.String),
  content: Schema.String,
  authorName: Schema.NullOr(Schema.String),
  authorMemberId: Schema.NullOr(Schema.String),
  createdAt: Schema.Date,
  url: Schema.String,
  attachments: Schema.Array(AttachmentSummary),
});

export const REPLY_SELECT = {
  id: true,
  repliesToId: true,
  content: true,
  createdAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} as const;

export type ReplyRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof REPLY_SELECT;
}>;

const REPLY_CURSOR_DESCRIPTION =
  "A reply id from SearchReintersect, or the nextReplyCursor returned by the previous page of this conversation.";

const ReplyCursor = EntityId.pipe(
  Schema.annotations({
    description: REPLY_CURSOR_DESCRIPTION,
    jsonSchema: { type: "string", description: REPLY_CURSOR_DESCRIPTION },
  }),
);

export const GetConversation = Tool.make("GetConversation", {
  parameters: {
    conversationId: Schema.propertySignature(EntityId).annotations({
      description: "Exact conversation ID returned by SearchReintersect or GetConversations.",
    }),
    includeReplies: Schema.Boolean.pipe(
      Schema.annotations({
        description:
          "Whether to include the first page of replies with the conversation. Defaults to true.",
      }),
      Schema.optional,
    ),
    replyCursor: Schema.Union(
      ReplyCursor,
      Schema.Null.pipe(
        Schema.annotations({
          description: "Null, which starts from the first reply exactly like omitting the cursor.",
        }),
      ),
    ).pipe(
      Schema.annotations({
        description:
          "Inclusive reply cursor: the identified reply is returned first. Pass a reply id from SearchReintersect to open that result, or nextReplyCursor, which identifies the first unseen reply, to continue pagination. Omit for the first replies page.",
      }),
      Schema.optional,
    ),
    replyLimit: Schema.Int.pipe(
      Schema.between(1, 50),
      Schema.annotations({ description: "Maximum replies per page, 1-50. Defaults to 20." }),
      Schema.optional,
    ),
  },
  description:
    "Read one conversation by exact ID, including its formal Decision when present and its first page of replies by default. To open a reply found by SearchReintersect, pass the result's conversationId and use its reply id as replyCursor. Set includeReplies to false when only the conversation and Decision are needed.",
  dependencies: [CurrentUser, PrismaService, MemoryScheduling, AnalyticsService],
  success: Schema.Struct({
    id: Schema.String,
    title: Schema.String,
    content: Schema.String,
    authorName: Schema.NullOr(Schema.String),
    authorMemberId: Schema.NullOr(Schema.String),
    circle: Schema.Struct({
      emoji: Schema.String,
      id: Schema.String,
      name: Schema.String,
      slug: Schema.String,
    }),
    createdAt: Schema.Date,
    replyCount: Schema.Number,
    url: Schema.String,
    attachments: Schema.Array(AttachmentSummary),
    decision: Schema.NullOr(
      Schema.Struct({
        id: Schema.String,
        title: Schema.String,
        summary: Schema.String,
        content: Schema.String,
        decidedAt: Schema.Date,
        resolvedByName: Schema.NullOr(Schema.String),
        url: Schema.String,
      }),
    ),
    hasMoreReplies: Schema.Boolean.pipe(
      Schema.annotations({ description: "Whether another reply page is available." }),
      Schema.optional,
    ),
    nextReplyCursor: EntityId.pipe(
      Schema.annotations({
        description:
          "Inclusive cursor identifying the first unseen reply. Pass it as replyCursor to continue without gaps.",
      }),
      Schema.optional,
    ),
    replies: Schema.optional(Schema.Array(Reply)),
  }),
  failure: Schema.Union(
    ConversationNotFoundError,
    InvalidConversationReplyCursorError,
    ToolExecutionFailedError,
  ),
})
  .annotate(Tool.Title, "Get Conversation")
  .annotate(InvocationStatus, {
    invoking: "Opening a conversation",
    invoked: "Opened a conversation",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

interface ResolveReplyOptions {
  readonly attachments?: ReadonlyArray<AttachmentSummary>;
  readonly pollResults?: ReadonlyArray<{ readonly text: string }>;
  readonly postId: string;
  readonly reply: ReplyRow;
  readonly teamSlug: string;
}

export const resolveReply = Effect.fn("ai.GetConversation.resolveReply")(function* ({
  attachments = [],
  pollResults = [],
  postId,
  reply,
  teamSlug,
}: ResolveReplyOptions) {
  const content = yield* convertToPlainText("comments", reply.content as JSONContent, {
    assetMarkers: true,
  });

  return {
    id: reply.id,
    parentReplyId: reply.repliesToId,
    content: appendPollResults(content, pollResults),
    authorName: formatActorName(reply.author),
    authorMemberId: reply.author.kind === "member" ? (reply.author.member?.id ?? null) : null,
    createdAt: reply.createdAt,
    url: getReplyPermalink({
      origin: appUrl,
      parentReplyId: reply.repliesToId,
      postId,
      replyId: reply.id,
      teamSlug,
    }),
    attachments,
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
    Effect.catchTag("NoSuchElementException", () => {
      const guidance = `Conversation ${conversationId} was not found or is not accessible. Use an id returned by SearchReintersect or GetConversations.`;

      return new ConversationNotFoundError({
        conversationId,
        guidance,
        message: guidance,
      });
    }),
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

  yield* pipe(
    replyCursor,
    Option.fromNullable,
    Option.match({
      onNone: () => Effect.void,
      onSome: (cursor) =>
        withSafeToolFailure(
          db.teamMessageBoardPostComment.findFirst({
            where: {
              id: cursor,
              postId: conversationId,
              post: { team: circleWhere },
              ...replyScope,
            },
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

  const pageSize = replyLimit ?? PAGE_SIZE;
  const replyRows = yield* withSafeToolFailure(
    db.teamMessageBoardPostComment.findMany({
      where: {
        postId: conversationId,
        post: { team: circleWhere },
        ...replyScope,
      },
      select: REPLY_SELECT,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: pageSize + 1,
      cursor: replyCursor ? { id: replyCursor } : undefined,
    }),
  );
  const {
    attachments,
    replies,
    content: hydratedContent,
  } = yield* hydrate(replyRows.slice(0, pageSize));
  const hasMoreReplies = replyRows.length > pageSize;

  yield* engage;

  return {
    ...result,
    content: hydratedContent,
    attachments,
    replies,
    hasMoreReplies,
    ...(hasMoreReplies && { nextReplyCursor: replyRows.at(pageSize)?.id }),
  };
});
