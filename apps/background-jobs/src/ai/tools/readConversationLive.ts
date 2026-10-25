import type { Tool } from "@effect/ai";
import type { EffectToolFn } from "@reintersect/effect/ai";
import type { JSONContent } from "@tiptap/core";
import type { ReadConversation } from "#ai/tools/readConversation";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, pipe, String } from "effect";
import {
  AGENT_MESSAGE_BUDGETS,
  loadAgentMessages,
  postMessageInput,
  replyMessageInput,
} from "#ai/agentMessages/index";
import { agentWindow } from "#ai/tools/agentConversationWindow";
import { attachmentSummaries } from "#ai/tools/attachmentSummaries";
import { readableCircleWhere, sharedRepliesOnly, ToolAudience } from "#ai/tools/audience";
import { circleMessagePage } from "#ai/tools/circleConversationMessages";
import { rawMessageId } from "#ai/tools/conversationAccess";
import { CARD_DETAIL_SELECT, cardDetail, cardTitle } from "#ai/tools/conversationCard";
import { type ReplyRow, resolveReply } from "#ai/tools/conversationReplies";
import { conversationResources } from "#ai/tools/conversationResources";
import { formatConversationAuthor, formatDisplayName, withSafeToolFailure } from "#ai/tools/lib";
import {
  conversationNotFound,
  MERGED_INTO_SELECT,
  mergedConversation,
} from "#ai/tools/readConversationGuards";
import { engageAppConversationOnAgentRead } from "#appStreams/engagement";
import { decisionDocumentText } from "#decisions/decisionText";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";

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

export const ReadConversationLive = Effect.fn("ai.ReadConversationLive")(function* ({
  conversationId,
  ...options
}: Tool.Parameters<typeof ReadConversation>): EffectToolFn<typeof ReadConversation> {
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;
  const audience = yield* ToolAudience;

  const circleWhere = yield* readableCircleWhere(currentUser);
  const sharedOnly = yield* sharedRepliesOnly;
  const replyScope = sharedOnly ? CONNECT_SHARED_REPLY_WHERE : PUBLISHED_COMMENT;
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
  );

  if (conversation === null) {
    const agent = yield* agentWindow({ conversationId, ...options });

    return yield* Option.match(agent, {
      onSome: Effect.succeed,
      onNone: () => conversationNotFound(conversationId),
    });
  }

  yield* Effect.transposeMapOption(Option.fromNullable(conversation.mergedInto), (target) =>
    mergedConversation({ circleId: conversation.team.id, conversationId, target }),
  );

  const card = Option.fromNullable(conversation.card);
  const messageScope = { circleId: conversation.team.id, sharedOnly };
  const [title, opening] = yield* withSafeToolFailure(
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
      loadAgentMessages({
        rows: [postMessageInput(conversation)],
        audience,
        viewer: Option.some(currentUser),
        budget: AGENT_MESSAGE_BUDGETS.opening,
        replyScope: messageScope,
      }),
    ]),
  );
  const writtenContent = Option.match(Array.head(opening), {
    onNone: () => "",
    onSome: ({ body }) => body,
  });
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
      organizationId: currentUser.orgId,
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
    kind: "post" as const,
    title,
    content,
    authorName: formatConversationAuthor(conversation.author),
    authorMemberId:
      conversation.author.kind === "member" ? (conversation.author.member?.id ?? null) : null,
    circle: conversation.team,
    createdAt: conversation.createdAt,
    messageCount: replyCount,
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
      const rendered = yield* loadAgentMessages({
        rows: Array.map(rows, replyMessageInput),
        audience,
        viewer: Option.some(currentUser),
        budget: AGENT_MESSAGE_BUDGETS.readConversation,
        replyScope: messageScope,
      });
      const replies = Array.map(Array.zip(rows, rendered), ([reply, message], index) =>
        resolveReply({
          attachments: replyAttachments[index] ?? [],
          postId: conversation.id,
          reply,
          rendered: message,
          teamSlug: conversation.team.slug,
        }),
      );

      return {
        attachments,
        messages: replies.map((reply) => ({ ...reply, role: "person" as const })),
      };
    }).pipe(Effect.withSpan("ai.ReadConversation.hydrateAttachments"), withSafeToolFailure);

  const position =
    options.position.kind === "around" &&
    rawMessageId(options.position.messageId) === conversationId
      ? { kind: "start" as const }
      : options.position;
  const page = yield* circleMessagePage({
    ...options,
    position,
    conversationId,
    circleWhere,
    replyScope,
  });
  const hydrated = yield* hydrate(page.rows);
  const resources = yield* conversationResources(conversationId);

  yield* engage;

  return { ...result, ...hydrated, previous: page.previous, next: page.next, resources };
});
