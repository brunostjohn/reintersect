import type { Tool } from "@effect/ai";
import type { EffectToolFn } from "@reintersect/effect/ai";
import type { JSONContent } from "@tiptap/core";
import type { GetConversation } from "#ai/tools/getConversation";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText, convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, pipe, String } from "effect";
import { attachmentSummaries } from "#ai/tools/attachmentSummaries";
import { readableCircleWhere, sharedRepliesOnly } from "#ai/tools/audience";
import { CARD_DETAIL_SELECT, cardDetail, cardTitle } from "#ai/tools/conversationCard";
import { type ReplyRow, resolveReply } from "#ai/tools/conversationReplies";
import { firstReplyPage, latestReplyPage } from "#ai/tools/conversationReplyPages";
import {
  conversationNotFound,
  MERGED_INTO_SELECT,
  mergedConversation,
} from "#ai/tools/getConversationGuards";
import { liveIntegrationBlockTexts } from "#ai/tools/integrations/blockTexts";
import { formatConversationAuthor, formatDisplayName, withSafeToolFailure } from "#ai/tools/lib";
import { engageAppConversationOnAgentRead } from "#appStreams/engagement";
import { decisionDocumentText } from "#decisions/decisionText";
import { appendPollResults, loadPollResults } from "#polls/results";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";

const PAGE_SIZE = 20;

const FROM_CHAT_BODY =
  "Reintersect gathered this conversation from the circle chat, so it has no opening post; its messages are the replies.";

const fromChatBody = (whereStands: string | null | undefined) =>
  pipe(
    Option.fromNullable(whereStands),
    Option.filter(String.isNonEmpty),
    Option.match({
      onNone: () => FROM_CHAT_BODY,
      onSome: (line) => `${FROM_CHAT_BODY} Where it stands: ${line}`,
    }),
  );

export const GetConversationLive = Effect.fn("ai.GetConversationLive")(function* ({
  before,
  conversationId,
  from,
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
        aiGeneratedTitle: true,
        content: true,
        createdAt: true,
        ...postCountsSelect,
        appStreamId: true,
        promotedAt: true,
        engagedAt: true,
        fromChat: true,
        mergedInto: { select: MERGED_INTO_SELECT },
        card: { select: CARD_DETAIL_SELECT },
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

  yield* Effect.transposeMapOption(Option.fromNullable(conversation.mergedInto), (target) =>
    mergedConversation({ circleId: conversation.team.id, conversationId, target }),
  );

  const card = Option.fromNullable(conversation.card);
  const integrationBlocks = yield* withSafeToolFailure(
    liveIntegrationBlockTexts({
      documents: [conversation.content as JSONContent],
      user: currentUser,
    }),
  );
  const [title, writtenContent] = yield* withSafeToolFailure(
    Effect.all([
      Option.match(Option.flatMap(card, cardTitle), {
        onSome: Effect.succeed,
        onNone: () =>
          conversationTitlePlainText(
            {
              title: conversation.title as JSONContent,
              aiGeneratedTitle: conversation.aiGeneratedTitle,
            },
            { assetMarkers: true },
          ),
      }),
      convertToPlainText("posts", conversation.content as JSONContent, {
        assetMarkers: true,
        integrationBlocks,
      }),
    ]),
  );
  const content =
    conversation.fromChat && String.isEmpty(String.trim(writtenContent))
      ? fromChatBody(Option.getOrUndefined(card)?.whereStands)
      : writtenContent;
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
  const cardState = yield* Effect.transposeMapOption(card, (row) =>
    cardDetail({
      card: row,
      postId: conversation.id,
      replyScope,
      teamSlug: conversation.team.slug,
    }),
  ).pipe(withSafeToolFailure);
  const replyCount = yield* Effect.if(sharedOnly, {
    onTrue: () =>
      withSafeToolFailure(
        db.teamMessageBoardPostComment.count({
          where: { postId: conversation.id, ...replyScope },
        }),
      ),
    onFalse: () => Effect.succeed(postCounts(conversation).commentCount),
  });
  const result = {
    id: conversation.id,
    title,
    content,
    authorName: formatConversationAuthor(conversation.author),
    authorMemberId:
      conversation.author.kind === "member" ? (conversation.author.member?.id ?? null) : null,
    circle: conversation.team,
    createdAt: conversation.createdAt,
    replyCount,
    url: conversationUrl,
    fromChat: conversation.fromChat,
    card: Option.getOrNull(cardState),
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
      const replyBlocks = yield* liveIntegrationBlockTexts({
        documents: Array.map(rows, (reply) => reply.content as JSONContent),
        user: currentUser,
      });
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
          circleId: conversation.team.id,
          integrationBlocks: replyBlocks,
          pollResults: pollResults.filter(({ messageId }) => messageId === reply.id),
          postId: conversation.id,
          reply,
          sharedOnly,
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

  const page = {
    circleWhere,
    conversationId,
    pageSize: replyLimit ?? PAGE_SIZE,
    replyScope,
  };

  if (from === "latest" || before !== undefined) {
    const latest = yield* latestReplyPage({ ...page, before });
    const hydrated = yield* hydrate(latest.pageRows);

    yield* engage;

    return {
      ...result,
      ...hydrated,
      hasEarlierReplies: latest.hasEarlierReplies,
      ...Option.match(latest.earlierReplyCursor, {
        onNone: () => ({}),
        onSome: (earlierReplyCursor) => ({ earlierReplyCursor }),
      }),
    };
  }

  const { hasMoreReplies, nextReplyCursor, pageRows } = yield* firstReplyPage({
    ...page,
    replyCursor,
  });
  const hydrated = yield* hydrate(pageRows);

  yield* engage;

  return {
    ...result,
    ...hydrated,
    hasMoreReplies,
    ...(hasMoreReplies && { nextReplyCursor }),
  };
});
