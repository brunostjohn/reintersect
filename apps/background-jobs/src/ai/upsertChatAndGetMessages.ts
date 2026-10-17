import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { ModelMessage, UserContent } from "ai";
import type { ClientToolResult } from "#ai/clientTools/index";
import type { AgentUIMessage } from "#exports/ai/index";
import {
  agentConversationWritableBy,
  type ModelProvider,
  type Prisma,
  PrismaService,
} from "@reintersect/database";
import { assistantTranscriptInclude } from "@reintersect/database/agentTranscript/prisma";
import { updateConversationState } from "@reintersect/database/turnState";
import { clampSortPath } from "@reintersect/database/ulid";
import { InvalidTiptapContentError } from "@reintersect/effect/errors";
import { captureFirstForeignTurn } from "@reintersect/effect/services";
import {
  containsSystemMetadataSentinel,
  SYSTEM_METADATA_SENTINEL_REJECTION,
} from "@reintersect/effect/utils";
import { INTEGRATION_BLOCK } from "@reintersect/tiptap/isomorphic";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { cancelUnansweredClientTools } from "#ai/cancelUnansweredClientTools";
import { deleteStalePendingCompactions, latestCompactionCheckpoint } from "#ai/compaction/index";
import { eventsToModelMessages } from "#ai/eventsToModelMessages";
import { captureNativeAttachmentsIncluded, nativeAttachmentParts } from "#ai/nativeAttachments";
import { resolveClientToolCall, reviseClientToolCalls } from "#ai/resolveClientToolCall";
import { getUserContent } from "#exports/ai/index";
import {
  claimSteersIncludedInContext,
  commitQueuedMessageAttachments,
  scheduleCommittedAttachmentSearchSync,
} from "#exports/services/messageQueue";
import { resolveCommitInitiator } from "./commitInitiator";

const CHAT_SELECT = {
  id: true,
  memberId: true,
  organizationId: true,
  title: true,
  hasMultipleParticipants: true,
  modelProvider: true,
  modelId: true,
  reasoningEffort: true,
} satisfies Prisma.MemberAgentConversationSelect;

export class ConversationAccessRevokedError extends Schema.TaggedError<ConversationAccessRevokedError>()(
  "ConversationAccessRevokedError",
  {
    conversationId: Schema.String,
    memberId: Schema.String,
  },
) {}

export interface UpsertChatAndGetMessagesOptions {
  chatId: string;
  streamId: string;
  eventId?: string;
  queuedMessageId?: string;
  assistantMessageId?: string;
  modelProvider: ModelProvider;
  modelId: string;
  reasoningEffort?: ReasoningEffort;
  memberId: string;
  organizationId: string;
  userId: string;
  newUiMessage?: AgentUIMessage;
  clientToolResult?: ClientToolResult;
  modelDetails?: ModelDetails;
  claimStream?: boolean;
}

const userTurnOf = (message: AgentUIMessage | undefined) =>
  Option.fromNullable(message).pipe(
    Option.flatMap((turn) =>
      Option.map(Option.fromNullable(getUserContent(turn)), (content) => ({
        id: turn.id,
        content,
      })),
    ),
  );

export const upsertChatAndGetMessages = Effect.fn("ai.upsertChatAndGetMessages")(function* ({
  chatId,
  streamId,
  eventId,
  assistantMessageId,
  modelProvider,
  modelId,
  reasoningEffort,
  newUiMessage,
  queuedMessageId,
  memberId,
  organizationId,
  userId,
  clientToolResult,
  modelDetails,
  claimStream = false,
}: UpsertChatAndGetMessagesOptions) {
  const db = yield* PrismaService;

  const userTurn = userTurnOf(newUiMessage);

  if (Option.exists(userTurn, ({ content }) => getMatchingNodes(content, "poll").length > 0)) {
    return yield* new InvalidTiptapContentError({ message: "Polls belong in posts or replies" });
  }

  if (
    Option.exists(
      userTurn,
      ({ content }) => getMatchingNodes(content, INTEGRATION_BLOCK).length > 0,
    )
  ) {
    return yield* new InvalidTiptapContentError({
      message: "App blocks belong in posts, replies or direct messages",
    });
  }

  if (Option.exists(userTurn, ({ content }) => containsSystemMetadataSentinel(content))) {
    return yield* new InvalidTiptapContentError({ message: SYSTEM_METADATA_SENTINEL_REJECTION });
  }

  const writable = yield* db.memberAgentConversation
    .findFirst({
      where: {
        id: chatId,
        AND: [agentConversationWritableBy({ memberId, orgId: organizationId, userId })],
      },
      select: { ...CHAT_SELECT, codingSandbox: { select: { id: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));
  const codingEnabled = pipe(
    writable,
    Option.flatMapNullable(({ codingSandbox }) => codingSandbox),
    Option.isSome,
  );

  const chat = yield* Option.match(writable, {
    onNone: () =>
      Effect.gen(function* () {
        const existing = yield* db.memberAgentConversation
          .findUnique({ where: { id: chatId }, select: { id: true } })
          .pipe(Effect.map(Option.fromNullable));

        if (Option.isSome(existing)) {
          return yield* new ConversationAccessRevokedError({ conversationId: chatId, memberId });
        }

        return yield* db.memberAgentConversation.create({
          data: {
            id: chatId,
            title: "New Chat",
            memberId,
            organizationId,
            modelProvider,
            modelId,
            reasoningEffort,
            state: { create: { ongoingStreamId: streamId } },
          },
          select: CHAT_SELECT,
        });
      }),
    onSome: (current) =>
      Effect.if(
        current.modelProvider !== modelProvider ||
          current.modelId !== modelId ||
          (reasoningEffort !== undefined && current.reasoningEffort !== reasoningEffort),
        {
          onTrue: () =>
            db.memberAgentConversation.update({
              where: { id: chatId },
              data: { modelProvider, modelId, reasoningEffort },
              select: CHAT_SELECT,
            }),
          onFalse: () => Effect.succeed(current),
        },
      ).pipe(
        Effect.tap(() =>
          updateConversationState({
            conversationId: chatId,
            where: { OR: [{ ongoingStreamId: null }, { ongoingStreamId: streamId }] },
            data: { ongoingStreamId: streamId, generationRequestedAt: null, hasError: false },
          }).pipe(Effect.when(() => claimStream)),
        ),
      ),
  });

  yield* Option.match(Option.fromNullable(clientToolResult), {
    onNone: () => Effect.void,
    onSome: (result) =>
      resolveClientToolCall({
        chatId,
        ...result,
        subject: { memberId, orgId: organizationId, userId },
      }),
  });

  yield* Effect.transposeMapOption(
    Option.all({ userTurn, userEventId: Option.fromNullable(eventId) }),
    ({ userTurn: { id: userMessageId, content }, userEventId }) =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;

        const attachmentIds = yield* db.$transaction(
          Effect.gen(function* () {
            yield* db.memberAgentConversationUserMessage.upsert({
              where: { id: userMessageId, conversationId: chat.id },
              create: {
                id: userMessageId,
                conversationId: chat.id,
                authorId: memberId,
                content,
              },
              update: { content },
            });

            const committedAttachmentIds = yield* commitQueuedMessageAttachments({
              queuedMessageId: userMessageId,
              conversationId: chat.id,
              memberId,
              organizationId,
              userId,
            });

            yield* db.memberAgentConversationQueuedMessage.updateMany({
              where: { id: userMessageId, status: "Claimed" },
              data: { status: "Consumed", consumedAt: new Date(now) },
            });

            const lastEvent = yield* db.memberAgentConversationEvent.findFirst({
              where: {
                conversationId: chat.id,
                parentId: null,
                ...(assistantMessageId === undefined
                  ? {}
                  : {
                      OR: [
                        { assistantMessageId: null },
                        { assistantMessageId: { not: assistantMessageId } },
                      ],
                    }),
              },
              orderBy: { sortPath: "desc" },
              select: { sortPath: true },
            });

            yield* db.memberAgentConversationEvent.upsert({
              where: { id: userEventId, conversationId: chat.id },
              create: {
                id: userEventId,
                conversationId: chat.id,
                sortPath: clampSortPath({
                  candidate: userEventId,
                  lastSortPath: lastEvent?.sortPath ?? null,
                  nowMs: now,
                }),
                userMessageId,
              },
              update: {},
            });

            return committedAttachmentIds;
          }),
        );

        yield* scheduleCommittedAttachmentSearchSync({
          attachmentIds,
          queuedMessageId: userMessageId,
        });
      }),
  );

  if (Option.isSome(userTurn) || queuedMessageId !== undefined) {
    yield* captureFirstForeignTurn({
      conversationId: chat.id,
      ownerMemberId: chat.memberId,
      organizationId,
      userMessageId: Option.getOrUndefined(Option.map(userTurn, ({ id }) => id)),
      queuedMessageId,
    });
  }

  yield* deleteStalePendingCompactions(chat.id);

  const checkpoint = yield* latestCompactionCheckpoint(chat.id);

  const events = yield* db.memberAgentConversationEvent.findMany({
    where: {
      conversationId: chat.id,
      parentId: null,
      ...Option.match(checkpoint, {
        onNone: () => ({}),
        onSome: ({ sortPath }) => ({ sortPath: { gte: sortPath } }),
      }),
    },
    orderBy: [{ sortPath: "asc" }, { id: "asc" }],
    include: {
      userMessage: {
        include: {
          author: { select: { user: { select: { firstName: true, lastName: true } } } },
          attachments: {
            orderBy: { position: "asc" },
            include: { fileUpload: true },
          },
        },
      },
      assistantMessage: { include: assistantTranscriptInclude },
      systemEvent: true,
    },
  });

  yield* claimSteersIncludedInContext(
    chat.id,
    streamId,
    pipe(
      events,
      Array.filterMap((event) =>
        event.userMessageId !== null ? Option.some(event.id) : Option.none<string>(),
      ),
    ),
  );

  const [historyEvents, placeholderEvents] = Array.partition(
    events,
    (event) => assistantMessageId !== undefined && event.assistantMessageId === assistantMessageId,
  );
  const responseAlreadyPersisted = Array.some(
    placeholderEvents,
    (event) =>
      (event.assistantMessage?.message as AgentUIMessage | null)?.metadata?.timing?.finishedAt !==
      undefined,
  );
  const startedAt = pipe(
    Array.head(placeholderEvents),
    Option.flatMapNullable(
      (event) => (event.assistantMessage?.message as AgentUIMessage | null)?.metadata?.timing,
    ),
    Option.map((timing) => timing.startedAt),
    Option.getOrUndefined,
  );

  const {
    uiMessages,
    modelMessages: convertedModelMessages,
    cancelled,
  } = yield* eventsToModelMessages({
    chat,
    codingEnabled,
    events: historyEvents,
    loadPurpose: "generation",
    user: { memberId, orgId: organizationId, userId },
  });

  const newestFirstEvents = Array.reverse(historyEvents);
  const triggeringUserMessageId = newUiMessage?.role === "user" ? newUiMessage.id : undefined;
  const triggerAttachments =
    triggeringUserMessageId === undefined
      ? []
      : (newestFirstEvents.find((event) => event.userMessage?.id === triggeringUserMessageId)
          ?.userMessage?.attachments ?? []);
  const triggerAttachmentIds = new Set(triggerAttachments.map(({ id }) => id));
  const postCompactionAttachments = Array.flatMap(
    newestFirstEvents,
    (event) => event.userMessage?.attachments ?? [],
  );
  const newestAttachedEvent = newestFirstEvents.find(
    (event) => (event.userMessage?.attachments ?? []).length > 0,
  );
  const attachmentContextUserMessageId =
    triggeringUserMessageId ?? newestAttachedEvent?.userMessage?.id;
  const attachmentCandidates = [
    ...triggerAttachments,
    ...postCompactionAttachments.filter(({ id }) => !triggerAttachmentIds.has(id)),
  ];
  const {
    selected: selectedAttachments,
    parts: nativeParts,
    video: videoAttachments,
  } = yield* nativeAttachmentParts({
    orgId: organizationId,
    candidates: attachmentCandidates,
    modelDetails,
    codingEnabled,
  });
  const lastUserIndex = convertedModelMessages.map(({ role }) => role).lastIndexOf("user");
  const modelMessages = convertedModelMessages.map((message, index): ModelMessage => {
    if (index !== lastUserIndex || message.role !== "user" || nativeParts.length === 0)
      return message;
    const content: UserContent =
      typeof message.content === "string"
        ? [{ type: "text", text: message.content }, ...nativeParts]
        : [...message.content, ...nativeParts];
    return { ...message, content };
  });
  const attachedAttachments = lastUserIndex === -1 ? [] : selectedAttachments;
  const attachedVideos =
    lastUserIndex === -1 ? { transcriptCount: 0, pendingCount: 0 } : videoAttachments;

  yield* Effect.transposeMapOption(
    Option.fromNullable(attachmentContextUserMessageId),
    (userMessageId) =>
      captureNativeAttachmentsIncluded({
        user: { memberId, orgId: organizationId, userId },
        conversationId: chatId,
        userMessageId,
        modelProvider,
        modelId,
        candidates: attachmentCandidates,
        attached: attachedAttachments,
        selectionAfterCompaction: Option.isSome(checkpoint),
        video: attachedVideos,
      }).pipe(Effect.when(() => attachmentCandidates.length > 0)),
  );

  yield* Effect.annotateCurrentSpan("cancelledClientToolCalls", cancelled.length);
  yield* Effect.forEach(
    cancelled,
    ({ id }) =>
      reviseClientToolCalls({
        conversationId: chat.id,
        messageId: id,
        revise: (message) => Array.head(cancelUnansweredClientTools([message]).cancelled),
      }),
    { discard: true },
  );

  const attributionMemberId = yield* resolveCommitInitiator({
    conversationId: chat.id,
    history: historyEvents,
    checkpointSortPath: Option.getOrUndefined(checkpoint)?.sortPath,
    attributeSenders: chat.hasMultipleParticipants,
    codingEnabled,
  });

  return {
    chat,
    responseAlreadyPersisted,
    attributionMemberId,
    startedAt,
    uiMessages,
    modelMessages,
  };
});
