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
import { createUlid } from "@reintersect/database/ulid";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createServerTestLayer, runMutator } from "#__test__/index";
import {
  aiCopyServerMutators,
  MAX_COPY_ATTACHMENT_BYTES,
  MAX_COPY_ATTACHMENTS,
} from "#mutations/server/ai/copy";

const ATTACHMENT_FILE_NAME = "brief.pdf";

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

interface SeedSourceOptions {
  readonly eventCount?: number;
  readonly ongoingStreamId?: string;
  readonly trailingPlaceholder?: boolean;
  readonly pendingConnection?: boolean;
  readonly attachmentCount?: number;
  readonly attachmentBytes?: number;
}

const seedSourceConversation = Effect.fn("test.seedSourceConversation")(function* ({
  eventCount,
  ongoingStreamId,
  trailingPlaceholder = false,
  pendingConnection = false,
  attachmentCount = 0,
  attachmentBytes = 1024,
}: SeedSourceOptions = {}) {
  const db = yield* PrismaService;
  const conversationId = createId();
  const userMessageId = createId();
  const assistantMessageId = createId();
  const systemEventId = createId();
  const baseMs = Date.now();
  const eventIds = [0, 1, 2, 3].map((offset) => createUlid(baseMs + offset));

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Quarterly digest",
      modelProvider: "OpenAICodex",
      modelId: "gpt-5.5",
      hasMultipleParticipants: true,
      harnessState: { resumeToken: "harness-session" },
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
    data: { id: eventIds[0]!, conversationId, sortPath: eventIds[0]!, userMessageId },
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

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId,
      triggeredById: FABIA_MEMBER_ID,
      message: {
        id: assistantMessageId,
        role: "assistant",
        parts: [
          { type: "step-start" },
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
        ],
      } as PrismaJson.VercelAIUIMessage,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: eventIds[1]!,
      conversationId,
      sortPath: eventIds[1]!,
      assistantMessageId,
    },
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
    data: { id: eventIds[2]!, conversationId, sortPath: eventIds[2]!, systemEventId },
  });

  if (trailingPlaceholder) {
    const placeholderId = createId();

    yield* db.memberAgentConversationAssistantMessage.create({
      data: {
        id: placeholderId,
        conversationId,
        triggeredById: BRUNO_MEMBER_ID,
        message: {
          id: placeholderId,
          role: "assistant",
          parts: [{ type: "step-start", startedAt: baseMs }],
        } as PrismaJson.VercelAIUIMessage,
      },
    });
    yield* db.memberAgentConversationEvent.create({
      data: {
        id: eventIds[3]!,
        conversationId,
        sortPath: eventIds[3]!,
        assistantMessageId: placeholderId,
      },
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

  return { conversationId, assistantMessageId, sortPaths: eventIds };
});

const readCopy = Effect.fn("test.readCopy")(function* (newConversationId: string) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation
    .findFirst({
      where: { id: newConversationId },
      include: {
        events: {
          orderBy: { sortPath: "asc" },
          include: {
            userMessage: {
              include: {
                reactions: true,
                attachments: { orderBy: { position: "asc" }, include: { fileUpload: true } },
              },
            },
            assistantMessage: true,
            systemEvent: true,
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
        expect(copy.harnessState).toBeNull();
        expect(copy.hasMultipleParticipants).toBe(true);
        expect(copy.eventCount).toBe(3);
        expect(copy.messageCount).toBe(2);

        expect(copy.events).toHaveLength(3);
        expect(copy.events.map((event) => event.sortPath)).toStrictEqual(
          source.sortPaths.slice(0, 3),
        );
        expect(copy.events[0]?.userMessage?.authorId).toBe(FABIA_MEMBER_ID);
        expect(copy.events[0]?.userMessage?.reactions).toStrictEqual([]);

        const copiedAssistant = copy.events[1]?.assistantMessage;
        const copiedMessage = copiedAssistant?.message as { id: string } | undefined;

        expect(copiedAssistant?.id).toBeDefined();
        expect(copiedAssistant?.id).not.toBe(source.assistantMessageId);
        expect(copiedMessage?.id).toBe(copiedAssistant?.id);
        expect(copiedAssistant?.triggeredById).toBe(FABIA_MEMBER_ID);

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
    "settles a pending client tool and drops the in-flight placeholder mid-generation",
    Effect.fn(
      function* () {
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

        const copiedAssistant = copy.events[1]?.assistantMessage;
        const copiedMessage = copiedAssistant?.message as
          | { parts: Array<Record<string, unknown>> }
          | undefined;
        const parts = copiedMessage?.parts ?? [];

        expect(parts[2]).toMatchObject({
          type: "tool-createConnection",
          state: "output-available",
          output: { toolkitSlug: "gmail", outcome: "cancelled" },
        });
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
        yield* runMutator(aiCopyServerMutators.copyConversation, { args, ctx: brunoContext });

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: args.newConversationId },
        });

        expect(events).toHaveLength(3);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});
