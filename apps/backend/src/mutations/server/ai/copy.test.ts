import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { storedItemDetail, transcriptRows } from "@reintersect/database/agentTranscript";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
  toPrismaSegmentCreate,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createServerTestLayer, runMutator } from "#__test__/index";
import {
  aiCopyServerMutators,
  MAX_COPY_ATTACHMENT_BYTES,
  MAX_COPY_ATTACHMENTS,
  MAX_COPY_ROWS,
} from "#mutations/server/ai/copy";

const ATTACHMENT_FILE_NAME = "brief.pdf";

const CONNECTOR_OUTPUT = {
  successful: true,
  error: null,
  data: {
    results: [
      {
        tool_slug: "LINEAR_LIST_ISSUES",
        index: 0,
        error: null,
        response: { successful: true, data: { issues: [{ id: "REI-1" }, { id: "REI-2" }] } },
      },
    ],
    total_count: 1,
    success_count: 1,
    error_count: 0,
  },
};

const CONNECTOR_CALL = {
  type: "tool-ExecuteConnectorTools",
  toolCallId: "call-execute",
  state: "output-available",
  input: { tools: [{ tool_slug: "LINEAR_LIST_ISSUES", arguments: { limit: 2 } }] },
  output: CONNECTOR_OUTPUT,
};

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const copyArgs = (sourceConversationId: string) => ({
  sourceConversationId,
  newConversationId: createId(),
  participantId: createId(),
  readStateId: createId(),
});

interface SeedAssistantMessageOptions {
  readonly conversationId: string;
  readonly eventId: string;
  readonly triggeredById: string;
  readonly message: PrismaJson.VercelAIUIMessage;
  readonly completedAt: Date | null;
}

const seedAssistantMessage = Effect.fn("test.seedAssistantMessage")(function* ({
  conversationId,
  eventId,
  triggeredById,
  message,
  completedAt,
}: SeedAssistantMessageOptions) {
  const db = yield* PrismaService;
  const rows = transcriptRows({
    conversationId,
    parentEvent: { id: eventId, sortPath: eventId },
    message,
    settled: completedAt !== null,
  });

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: message.id,
      conversationId,
      triggeredById,
      ...transcriptMessageData({ message, rows, seededAt: new Date() }),
      completedAt,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, assistantMessageId: message.id },
  });
  yield* db.memberAgentConversationAssistantSegment.createMany({
    data: rows.segments.map(toPrismaSegmentCreate),
  });
  yield* db.memberAgentConversationEvent.createMany({ data: rows.events });
  yield* db.memberAgentConversationAssistantItem.createMany({ data: rows.items });

  const stored = rows.details.map(storedItemDetail);

  yield* db.memberAgentConversationAssistantItemDetail.createMany({
    data: stored.map(({ detail }) => detail),
  });
  yield* db.memberAgentConversationAssistantItemOutput.createMany({
    data: stored.flatMap(({ output }) => Option.toArray(output)),
  });

  return rows;
});

interface SeedSourceOptions {
  readonly eventCount?: number;
  readonly ongoingStreamId?: string;
  readonly trailingPlaceholder?: boolean;
  readonly pendingConnection?: boolean;
  readonly attachmentCount?: number;
  readonly attachmentBytes?: number;
  readonly extraSteps?: number;
  readonly connectorCall?: boolean;
}

const seedSourceConversation = Effect.fn("test.seedSourceConversation")(function* ({
  eventCount,
  ongoingStreamId,
  trailingPlaceholder = false,
  pendingConnection = false,
  attachmentCount = 0,
  attachmentBytes = 1024,
  extraSteps = 0,
  connectorCall = false,
}: SeedSourceOptions = {}) {
  const db = yield* PrismaService;
  const conversationId = createId();
  const userMessageId = createId();
  const assistantMessageId = createId();
  const systemEventId = createId();
  const baseMs = Date.now();
  const eventIds = [
    createUlid(baseMs),
    createUlid(baseMs + 1),
    createUlid(baseMs + 2),
    createUlid(baseMs + 3),
  ] as const;

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Quarterly digest",
      modelProvider: "OpenAICodex",
      modelId: "gpt-5.5",
      hasMultipleParticipants: true,
      eventCount: eventCount ?? 3,
      messageCount: 2,
      lastRespondedById: FABIA_MEMBER_ID,
      ongoingStreamId: ongoingStreamId ?? null,
    },
  });

  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: userMessageId,
      conversationId,
      authorId: FABIA_MEMBER_ID,
      content: { type: "doc", content: [] },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: eventIds[0], conversationId, sortPath: eventIds[0], userMessageId },
  });

  const attachmentFileIds = Array.from({ length: attachmentCount }, () => createId());

  if (attachmentFileIds.length > 0) {
    yield* db.fileUpload.createMany({
      data: attachmentFileIds.map((fileUploadId) => ({
        id: fileUploadId,
        fileName: ATTACHMENT_FILE_NAME,
        mimeType: "application/pdf",
        fileSize: attachmentBytes,
        memberId: BRUNO_MEMBER_ID,
        locationId: userMessageId,
        bucket: "agent-attachments-test",
        objectUrl: `${REINTERSECT_ORG_ID}/${conversationId}/${userMessageId}/${fileUploadId}-${ATTACHMENT_FILE_NAME}`,
        status: "Uploaded" as const,
        agentAttachmentSource: "Picker" as const,
      })),
    });
    yield* db.memberAgentConversationAttachment.createMany({
      data: attachmentFileIds.map((fileUploadId, position) => ({
        id: createId(),
        fileUploadId,
        userMessageId,
        position,
      })),
    });
  }

  const assistantMessage = {
    id: assistantMessageId,
    role: "assistant",
    metadata: {
      timing: {
        startedAt: baseMs,
        finishedAt: baseMs + 1,
        steps: [{ startedAt: baseMs, finishedAt: baseMs + 1 }],
      },
    },
    parts: [
      { type: "step-start" },
      ...(connectorCall ? [CONNECTOR_CALL] : []),
      { type: "text", text: "Here you go.", state: "done" },
      ...(pendingConnection
        ? [
            {
              type: "tool-createConnection",
              toolCallId: "call-1",
              state: "input-available",
              input: { toolkitSlug: "gmail", purpose: "read your inbox" },
            },
          ]
        : []),
      ...Array.from({ length: extraSteps }, () => ({ type: "step-start" })),
    ],
  } as PrismaJson.VercelAIUIMessage;
  const assistantRows = yield* seedAssistantMessage({
    conversationId,
    eventId: eventIds[1],
    triggeredById: FABIA_MEMBER_ID,
    message: assistantMessage,
    completedAt: new Date(baseMs + 1),
  });

  yield* db.memberAgentConversationSystemEvent.create({
    data: {
      id: systemEventId,
      conversationId,
      kind: "summary",
      data: { summary: "Earlier context was condensed." },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: eventIds[2], conversationId, sortPath: eventIds[2], systemEventId },
  });

  if (trailingPlaceholder) {
    const placeholderId = createId();

    yield* seedAssistantMessage({
      conversationId,
      eventId: eventIds[3],
      triggeredById: BRUNO_MEMBER_ID,
      message: {
        id: placeholderId,
        role: "assistant",
        metadata: { timing: { startedAt: baseMs, steps: [] } },
        parts: [{ type: "step-start", startedAt: baseMs }],
      } as PrismaJson.VercelAIUIMessage,
      completedAt: null,
    });
  }

  yield* db.memberAgentConversationSummary.create({
    data: { id: createId(), memberAgentConversationId: conversationId, summary: "Digest so far" },
  });
  yield* db.memberAgentConversationArtifact.create({
    data: {
      id: createId(),
      memberAgentConversationId: conversationId,
      artifactType: "link",
      artifactData: {
        url: "https://example.com",
        title: "Example",
        description: "Example page",
        image: "",
        siteName: "example.com",
        integration: { type: "composio", providerSlug: "gmail" },
      },
    },
  });

  yield* db.sharedMemberToMemberAgentConversation.create({
    data: {
      id: createId(),
      memberId: FABIA_MEMBER_ID,
      conversationId,
      permission: "readWrite",
      grantedById: BRUNO_MEMBER_ID,
    },
  });

  yield* db.memberAgentConversationMessageReaction.create({
    data: { id: createId(), memberId: FABIA_MEMBER_ID, userMessageId, emoji: "👍" },
  });

  return { conversationId, assistantMessage, assistantRows, sortPaths: eventIds };
});

const readCopy = Effect.fn("test.readCopy")(function* (newConversationId: string) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation
    .findFirst({
      where: { id: newConversationId },
      include: {
        events: {
          where: { parentId: null },
          orderBy: { sortPath: "asc" },
          include: {
            userMessage: {
              include: {
                reactions: true,
                attachments: { orderBy: { position: "asc" }, include: { fileUpload: true } },
              },
            },
            assistantMessage: { include: assistantTranscriptInclude },
            systemEvent: true,
            children: { orderBy: { sortPath: "asc" } },
          },
        },
        participants: true,
        readStates: true,
        sharedWithMembers: true,
        summaries: true,
        artifacts: true,
      },
    })
    .pipe(Effect.andThen(Option.fromNullable));

  return conversation;
});

describe("[zero.server] ai.copyConversation", () => {
  it.effect(
    "copies the transcript with attribution and provenance for a grantee",
    Effect.fn(
      function* () {
        const source = yield* seedSourceConversation();
        const args = copyArgs(source.conversationId);

        const result = yield* runMutator(aiCopyServerMutators.copyConversation, {
          args,
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const copy = yield* readCopy(args.newConversationId);

        expect(copy.memberId).toBe(FABIA_MEMBER_ID);
        expect(copy.title).toBe("Copy of Quarterly digest");
        expect(copy.copiedFromId).toBe(source.conversationId);
        expect(copy.hasMultipleParticipants).toBe(true);
        expect(copy.eventCount).toBe(3);
        expect(copy.messageCount).toBe(2);

        expect(copy.events).toHaveLength(3);
        expect(copy.events.map((event) => event.sortPath)).toStrictEqual(
          source.sortPaths.slice(0, 3),
        );
        expect(copy.events[0]?.userMessage?.authorId).toBe(FABIA_MEMBER_ID);
        expect(copy.events[0]?.userMessage?.reactions).toStrictEqual([]);

        const copiedEvent = yield* Option.fromNullable(copy.events[1]);
        const copiedAssistant = yield* Option.fromNullable(copiedEvent.assistantMessage);

        const copiedTranscript = yield* assembleAssistantMessageRow(copiedAssistant);

        expect(copiedAssistant.id).not.toBe(source.assistantMessage.id);
        expect(copiedAssistant.triggeredById).toBe(FABIA_MEMBER_ID);
        expect(copiedAssistant.schemaVersion).toBe(2);
        expect(copiedAssistant.completedAt).not.toBeNull();
        expect(copiedAssistant.message).toStrictEqual({
          id: copiedAssistant.id,
          role: "assistant",
          parts: [],
          metadata: source.assistantMessage.metadata,
        });
        expect(copiedTranscript.parts).toStrictEqual(source.assistantMessage.parts);

        expect(copiedEvent.children).toHaveLength(source.assistantRows.events.length);
        expect(
          copiedEvent.children.map(({ assistantSegmentId }) => assistantSegmentId),
        ).toStrictEqual(copiedAssistant.segments.map(({ id }) => id));
        expect(
          copiedEvent.children.every(({ sortPath }) => sortPath.startsWith(copiedEvent.sortPath)),
        ).toBe(true);
        expect(copiedAssistant.segments.every(({ id }) => id.startsWith(copiedEvent.id))).toBe(
          true,
        );

        expect(copy.participants).toHaveLength(1);
        expect(copy.participants[0]?.memberId).toBe(FABIA_MEMBER_ID);
        expect(copy.readStates).toHaveLength(1);
        expect(copy.sharedWithMembers).toStrictEqual([]);
        expect(copy.summaries).toHaveLength(1);
        expect(copy.artifacts).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "copies a stored tool output so the copy replays the full output",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* seedSourceConversation({ connectorCall: true });
        const args = copyArgs(source.conversationId);

        yield* runMutator(aiCopyServerMutators.copyConversation, { args, ctx: fabiaContext });

        const copy = yield* readCopy(args.newConversationId);
        const copiedAssistant = yield* Option.fromNullable(copy.events[1]?.assistantMessage);
        const copiedTranscript = yield* assembleAssistantMessageRow(copiedAssistant);
        const copiedOutputs = yield* db.memberAgentConversationAssistantItemOutput.findMany({
          where: { conversationId: args.newConversationId },
          select: { itemId: true, output: true },
        });
        const copiedDetail = yield* db.memberAgentConversationAssistantItemDetail.findUniqueOrThrow(
          { where: { itemId: `${copiedAssistant.id}:1` } },
        );

        expect(copiedOutputs).toStrictEqual([
          { itemId: `${copiedAssistant.id}:1`, output: CONNECTOR_OUTPUT },
        ]);
        expect(copiedDetail.part).toMatchObject({ output: { outputStored: true } });
        expect(copiedTranscript.parts).toStrictEqual(source.assistantMessage.parts);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "settles a pending client tool and drops the in-flight placeholder mid-generation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* seedSourceConversation({
          ongoingStreamId: createId(),
          trailingPlaceholder: true,
          pendingConnection: true,
        });
        const args = copyArgs(source.conversationId);

        const result = yield* runMutator(aiCopyServerMutators.copyConversation, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const copy = yield* readCopy(args.newConversationId);

        expect(copy.eventCount).toBe(3);
        expect(copy.events).toHaveLength(3);
        expect(copy.ongoingStreamId).toBeNull();

        const copiedEvent = yield* Option.fromNullable(copy.events[1]);
        const copiedAssistant = yield* Option.fromNullable(copiedEvent.assistantMessage);

        const { parts } = yield* assembleAssistantMessageRow(copiedAssistant);

        expect(parts[2]).toMatchObject({
          type: "tool-createConnection",
          state: "output-available",
          output: { toolkitSlug: "gmail", outcome: "cancelled" },
        });
        expect(source.assistantRows.message.transcriptSummary.pendingClientTools).toHaveLength(1);
        expect(copiedAssistant.transcriptSummary?.pendingClientTools).toStrictEqual([]);

        const copiedChildren = yield* db.memberAgentConversationEvent.count({
          where: { conversationId: args.newConversationId, parentId: { not: null } },
        });

        expect(copiedChildren).toBe(copiedEvent.children.length);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a member without access to the source",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* seedSourceConversation();

        yield* db.sharedMemberToMemberAgentConversation.deleteMany({
          where: { conversationId: source.conversationId },
        });

        const args = copyArgs(source.conversationId);
        const result = yield* runMutator(aiCopyServerMutators.copyConversation, {
          args,
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const copy = yield* db.memberAgentConversation.findFirst({
          where: { id: args.newConversationId },
        });

        expect(copy).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a conversation above the copy size cap",
    Effect.fn(
      function* () {
        const source = yield* seedSourceConversation({ eventCount: 1001 });
        const args = copyArgs(source.conversationId);

        const result = yield* runMutator(aiCopyServerMutators.copyConversation, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "This conversation is too large to copy" })),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a conversation whose transcript rows exceed the copy row cap",
    Effect.fn(
      function* () {
        const source = yield* seedSourceConversation({ extraSteps: MAX_COPY_ROWS / 2 });
        const args = copyArgs(source.conversationId);

        const result = yield* runMutator(aiCopyServerMutators.copyConversation, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "This conversation is too large to copy" })),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "keys copied attachments by the new file upload id",
    Effect.fn(
      function* () {
        const source = yield* seedSourceConversation({ attachmentCount: 2 });
        const args = copyArgs(source.conversationId);

        yield* runMutator(aiCopyServerMutators.copyConversation, { args, ctx: brunoContext });

        const copy = yield* readCopy(args.newConversationId);
        const copiedUserMessage = copy.events[0]?.userMessage;
        const attachments = copiedUserMessage?.attachments ?? [];

        expect(attachments).toHaveLength(2);
        expect(attachments.map((attachment) => attachment.fileUpload.objectUrl)).toStrictEqual(
          attachments.map(
            (attachment) =>
              `${REINTERSECT_ORG_ID}/${args.newConversationId}/${copiedUserMessage?.id}/${attachment.fileUploadId}-${ATTACHMENT_FILE_NAME}`,
          ),
        );
        expect(attachments[0]?.fileUpload.objectUrl).not.toBe(attachments[1]?.fileUpload.objectUrl);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a conversation above the attachment count cap",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* seedSourceConversation({
          attachmentCount: MAX_COPY_ATTACHMENTS + 1,
        });
        const args = copyArgs(source.conversationId);

        const result = yield* runMutator(aiCopyServerMutators.copyConversation, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "This conversation has too many attachments to copy",
            }),
          ),
        );

        const copied = yield* db.fileUpload.count({
          where: { objectUrl: { startsWith: `${REINTERSECT_ORG_ID}/${args.newConversationId}/` } },
        });

        expect(copied).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a conversation above the attachment size cap",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* seedSourceConversation({
          attachmentCount: 2,
          attachmentBytes: MAX_COPY_ATTACHMENT_BYTES,
        });
        const args = copyArgs(source.conversationId);

        const result = yield* runMutator(aiCopyServerMutators.copyConversation, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "This conversation's attachments are too large to copy",
            }),
          ),
        );

        const copied = yield* db.fileUpload.count({
          where: { objectUrl: { startsWith: `${REINTERSECT_ORG_ID}/${args.newConversationId}/` } },
        });

        expect(copied).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "is idempotent for an already-created copy",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* seedSourceConversation();
        const args = copyArgs(source.conversationId);

        yield* runMutator(aiCopyServerMutators.copyConversation, { args, ctx: brunoContext });

        const firstCopyEventCount = yield* db.memberAgentConversationEvent.count({
          where: { conversationId: args.newConversationId },
        });

        yield* runMutator(aiCopyServerMutators.copyConversation, { args, ctx: brunoContext });

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: args.newConversationId, parentId: null },
        });
        const eventCount = yield* db.memberAgentConversationEvent.count({
          where: { conversationId: args.newConversationId },
        });

        expect(events).toHaveLength(3);
        expect(eventCount).toBe(firstCopyEventCount);
        expect(eventCount).toBe(3 + source.assistantRows.events.length);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});
