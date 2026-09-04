import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { ModelMessage, UserContent } from "ai";
import type { ClientToolResult } from "#ai/clientTools/index";
import type { AgentUIMessage } from "#exports/ai/index";
import {
  agentConversationWritableBy,
  type ModelProvider,
  PrismaService,
} from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { clampSortPath } from "@reintersect/database/ulid";
import { InvalidTiptapContentError } from "@reintersect/effect/errors";
import { AnalyticsService, captureFirstForeignTurn, S3Service } from "@reintersect/effect/services";
import {
  containsSystemMetadataSentinel,
  neutralizeSystemMetadataSentinel,
  SYSTEM_METADATA_SENTINEL_REJECTION,
} from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { deleteStalePendingCompactions, latestCompactionCheckpoint } from "#ai/compaction/index";
import { eventsToModelMessages } from "#ai/eventsToModelMessages";
import { resolveClientToolCall } from "#ai/resolveClientToolCall";
import { getUserContent } from "#exports/ai/index";
import {
  claimSteersIncludedInContext,
  commitQueuedMessageAttachments,
} from "#exports/services/messageQueue";
import { resolveCommitInitiator } from "./commitInitiator";

export const refreshConversationCounts = Effect.fn("ai.refreshConversationCounts")(function* (
  chatId: string,
) {
  const db = yield* PrismaService;

  yield* db.$executeRaw(Prisma.sql`
    UPDATE "MemberAgentConversation" AS conversation
    SET "eventCount" = (
          SELECT count(*)::int
          FROM "MemberAgentConversationEvent" AS event
          WHERE event."conversationId" = conversation."id"
        ),
        "messageCount" = (
          SELECT count(*)::int
          FROM "MemberAgentConversationEvent" AS event
          WHERE event."conversationId" = conversation."id" AND event."systemEventId" IS NULL
        ),
        "updatedAt" = (now() AT TIME ZONE 'UTC')
    WHERE conversation."id" = ${chatId}`);
});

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
}

const MAX_NATIVE_ATTACHMENT_COUNT = 20;
const MAX_NATIVE_ATTACHMENT_BYTES = 32 * 1024 * 1024;
const MAX_NATIVE_TEXT_ATTACHMENT_BYTES = 256 * 1024;

const NATIVE_TEXT_MIME_TYPES: ReadonlyArray<string> = [
  "application/json",
  "application/xml",
  "application/x-yaml",
  "application/yaml",
  "application/toml",
  "application/javascript",
  "application/typescript",
  "application/x-sh",
];

const attachmentTextDecoder = new TextDecoder("utf-8", { fatal: false });

interface NativeAttachmentFile {
  fileName: string;
  fileSize: number;
  mimeType: string;
}

const isNativeTextAttachment = ({ fileSize, mimeType }: NativeAttachmentFile) =>
  fileSize <= MAX_NATIVE_TEXT_ATTACHMENT_BYTES &&
  (mimeType.startsWith("text/") || NATIVE_TEXT_MIME_TYPES.includes(mimeType));

const nativeAttachmentPart = (fileUpload: NativeAttachmentFile, bytes: Uint8Array) => {
  const { fileName, mimeType } = fileUpload;

  if (isNativeTextAttachment(fileUpload)) {
    return {
      type: "text" as const,
      text: `<attachment name="${fileName}" type="${mimeType}">\n${neutralizeSystemMetadataSentinel(attachmentTextDecoder.decode(bytes))}\n</attachment>`,
    };
  }

  return mimeType === "application/pdf"
    ? { type: "file" as const, data: bytes, mediaType: mimeType, filename: fileName }
    : { type: "image" as const, image: bytes, mediaType: mimeType };
};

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
}: UpsertChatAndGetMessagesOptions) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;

  const userTurn = userTurnOf(newUiMessage);

  if (Option.exists(userTurn, ({ content }) => containsSystemMetadataSentinel(content))) {
    return yield* new InvalidTiptapContentError({ message: SYSTEM_METADATA_SENTINEL_REJECTION });
  }

  const writable = yield* db.memberAgentConversation
    .findFirst({
      where: {
        id: chatId,
        AND: [agentConversationWritableBy({ memberId, orgId: organizationId, userId })],
      },
      select: { id: true, codingSandbox: { select: { id: true } } },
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
            ongoingStreamId: streamId,
            title: "New Chat",
            memberId,
            organizationId,
            modelProvider,
            modelId,
            reasoningEffort,
          },
        });
      }),
    onSome: () =>
      db.memberAgentConversation.update({
        where: { id: chatId },
        data: {
          ongoingStreamId: streamId,
          generationRequestedAt: null,
          hasError: false,
          modelProvider,
          modelId,
          reasoningEffort,
        },
      }),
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

        yield* db.$transaction(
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

            yield* commitQueuedMessageAttachments({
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
          }),
        );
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
      assistantMessage: true,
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
  const supportsImage = modelDetails?.inputModalities?.includes("image") === true;
  const supportsPdf = modelDetails?.inputModalities?.includes("pdf") === true;
  const supportedAttachments = attachmentCandidates
    .filter(
      ({ fileUpload }) =>
        (supportsImage && fileUpload.mimeType.startsWith("image/")) ||
        (supportsPdf && fileUpload.mimeType === "application/pdf") ||
        isNativeTextAttachment(fileUpload),
    )
    .slice(0, MAX_NATIVE_ATTACHMENT_COUNT);
  const runningBytes = Array.drop(
    Array.scan(supportedAttachments, 0, (total, { fileUpload }) => total + fileUpload.fileSize),
    1,
  );
  const selectedAttachments = Array.take(
    supportedAttachments,
    Array.takeWhile(runningBytes, (total) => total <= MAX_NATIVE_ATTACHMENT_BYTES).length,
  );

  const nativeParts = yield* Effect.forEach(selectedAttachments, ({ fileUpload }) =>
    s3
      .readAgentAttachment(fileUpload.objectUrl)
      .pipe(Effect.map((bytes) => nativeAttachmentPart(fileUpload, bytes))),
  );
  const [mediaParts, textParts] = Array.partition(nativeParts, ({ type }) => type === "text");
  const lastUserIndex = convertedModelMessages.map(({ role }) => role).lastIndexOf("user");
  const modelMessages = convertedModelMessages.map((message, index): ModelMessage => {
    if (index !== lastUserIndex || message.role !== "user" || nativeParts.length === 0)
      return message;
    const content: UserContent =
      typeof message.content === "string"
        ? [{ type: "text", text: message.content }, ...textParts, ...mediaParts]
        : [...message.content, ...textParts, ...mediaParts];
    return { ...message, content };
  });
  const attachedAttachments = lastUserIndex === -1 ? [] : selectedAttachments;

  if (attachmentCandidates.length > 0 && attachmentContextUserMessageId !== undefined) {
    const analytics = yield* Effect.serviceOption(AnalyticsService);
    yield* Option.match(analytics, {
      onNone: () => Effect.void,
      onSome: (service) =>
        service
          .sessionFromCtx({ memberId, orgId: organizationId, userId })
          .capture("agent_attachments_included_in_model_input", {
            conversation_id: chatId,
            user_message_id: attachmentContextUserMessageId,
            model_provider: modelProvider,
            model_id: modelId,
            native_image_count: attachedAttachments.filter(({ fileUpload }) =>
              fileUpload.mimeType.startsWith("image/"),
            ).length,
            native_pdf_count: attachedAttachments.filter(
              ({ fileUpload }) => fileUpload.mimeType === "application/pdf",
            ).length,
            native_text_count: attachedAttachments.filter(({ fileUpload }) =>
              isNativeTextAttachment(fileUpload),
            ).length,
            omitted_count: attachmentCandidates.length - attachedAttachments.length,
            selection_after_compaction: Option.isSome(checkpoint),
          })
          .pipe(Effect.ignore),
    });
  }

  yield* Effect.annotateCurrentSpan("cancelledClientToolCalls", cancelled.length);
  yield* Effect.forEach(
    cancelled,
    (message) =>
      db.memberAgentConversationAssistantMessage.update({
        where: { id: message.id, conversationId: chat.id },
        data: { message },
      }),
    { discard: true },
  );

  yield* refreshConversationCounts(chat.id);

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
