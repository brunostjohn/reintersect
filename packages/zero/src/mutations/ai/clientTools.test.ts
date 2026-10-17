import type { TranscriptPart } from "@reintersect/database/agentTranscript";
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
import { transcriptItemId, transcriptRows } from "@reintersect/database/agentTranscript";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
  toPrismaSegmentCreate,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator, runTransaction } from "#__test__/index";
import { aiClientToolMutators } from "#mutations/ai/clientTools";
import { cancelledClientToolPart } from "#mutations/ai/messageParts";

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

const parts = (...values: unknown[]) => values as TranscriptPart[];

const pendingConnection = {
  type: "tool-createConnection",
  toolCallId: "call-1",
  state: "input-available",
  input: { toolkitSlug: "gmail", purpose: "read your inbox" },
};

const pendingConnectionMessage = (assistantMessageId: string) => ({
  id: assistantMessageId,
  parts: parts(
    { type: "step-start" },
    { type: "text", text: "Let me connect that app.", state: "done" },
    pendingConnection,
  ),
});

const pendingChoice = {
  type: "tool-multiChoice",
  toolCallId: "call-1",
  state: "input-available",
  input: { questions: [{ title: "Ship it?", replies: [] }, { title: "Deploy where?" }] },
};

const pendingMultiChoiceMessage = (assistantMessageId: string) => ({
  id: assistantMessageId,
  parts: parts(pendingChoice),
});

const factsChainMessage = (assistantMessageId: string, choice: unknown) => ({
  id: assistantMessageId,
  parts: parts(
    { type: "step-start", startedAt: 1000 },
    {
      type: "tool-ExecuteConnectorTools",
      toolCallId: "call-0",
      state: "output-available",
      input: { tools: [{ tool_slug: "GMAIL_SEND_EMAIL" }, { tool_slug: "GMAIL_SEND_EMAIL" }] },
      output: { successful: true, error: null, data: { results: [] } },
    },
    {
      type: "tool-createConnection",
      toolCallId: "call-2",
      state: "output-available",
      input: { toolkitSlug: "linear", purpose: "read the issues assigned to you" },
      output: { outcome: "connected", toolkitSlug: "linear" },
    },
    choice,
  ),
});

interface SeedPendingOptions {
  readonly message: { readonly id: string; readonly parts: readonly TranscriptPart[] };
  readonly ongoingStreamId?: string;
}

const seedPendingConversation = Effect.fn("test.seedPendingConversation")(function* ({
  message,
  ongoingStreamId,
}: SeedPendingOptions) {
  const db = yield* PrismaService;
  const conversationId = createId();
  const assistantEventId = createUlid(Date.now());
  const rows = transcriptRows({
    conversationId,
    parentEvent: { id: assistantEventId, sortPath: assistantEventId },
    message,
    settled: true,
  });

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Pending tool",
      state: {
        create: { eventCount: 1, messageCount: 1, ongoingStreamId: ongoingStreamId ?? null },
      },
    },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: message.id,
      conversationId,
      message: { id: message.id, role: "assistant", parts: [] },
      ...rows.message,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: assistantEventId,
      conversationId,
      sortPath: assistantEventId,
      assistantMessageId: message.id,
    },
  });
  yield* db.memberAgentConversationAssistantSegment.createMany({
    data: Array.map(rows.segments, toPrismaSegmentCreate),
  });
  yield* db.memberAgentConversationEvent.createMany({ data: rows.events });
  yield* db.memberAgentConversationAssistantItem.createMany({ data: rows.items });
  yield* db.memberAgentConversationAssistantItemDetail.createMany({ data: rows.details });

  return conversationId;
});

const readTranscript = Effect.fn("test.readTranscript")(function* (assistantMessageId: string) {
  const db = yield* PrismaService;

  const row = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
    where: { id: assistantMessageId },
    include: assistantTranscriptInclude,
  });
  const { parts: assembled } = yield* assembleAssistantMessageRow(row);

  return { row, parts: assembled };
});

const toolItem = Effect.fn("test.toolItem")(function* (assistantMessageId: string) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationAssistantItem.findFirstOrThrow({
    where: { assistantMessageId, toolCallId: "call-1" },
    include: { detail: true, segment: true },
  });
});

describe("cancelledClientToolPart", () => {
  it("flips a pending createConnection part to the cancelled output", () => {
    const cancelled = cancelledClientToolPart(pendingConnection);

    expect(Option.getOrThrow(cancelled)).toMatchObject({
      type: "tool-createConnection",
      toolCallId: "call-1",
      state: "output-available",
      input: { toolkitSlug: "gmail", purpose: "read your inbox" },
      output: { toolkitSlug: "gmail", outcome: "cancelled" },
    });
  });

  it("flips a pending multiChoice part to all-skipped answers", () => {
    const cancelled = cancelledClientToolPart({
      type: "tool-multiChoice",
      toolCallId: "call-1",
      state: "input-available",
      input: { questions: [{ title: "Ship it?", replies: [] }, { title: "Deploy where?" }] },
    });

    expect(Option.getOrThrow(cancelled)).toMatchObject({
      state: "output-available",
      output: {
        answers: [
          { question: "Ship it?", selected: "skipped" },
          { question: "Deploy where?", selected: "skipped" },
        ],
      },
    });
  });

  it("returns none for an already-resolved part", () => {
    const cancelled = cancelledClientToolPart({
      ...pendingConnection,
      state: "output-available",
      output: { toolkitSlug: "gmail", outcome: "connected" },
    });

    expect(Option.isNone(cancelled)).toBe(true);
  });
});

describe("[zero.client] ai.rejectClientTool", () => {
  it.effect(
    "settles the item detail, its preview, and the pending summary for the owner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const assistantMessageId = createId();
        const conversationId = yield* seedPendingConversation({
          message: pendingConnectionMessage(assistantMessageId),
        });
        const before = yield* toolItem(assistantMessageId);

        const options = {
          args: {
            conversationId,
            messageId: assistantMessageId,
            toolCallId: "call-1",
            toolName: "createConnection" as const,
          },
          ctx: brunoContext,
        };
        const result = yield* runTransaction(aiClientToolMutators.rejectClientTool.effect(options));
        const persisted = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
          where: { id: assistantMessageId },
        });

        expect(result).toBeTypeOf("number");
        expect(result).toBe(persisted.updatedAt.getTime());
        expect(
          yield* runTransaction(aiClientToolMutators.rejectClientTool.effect(options)),
        ).toBeUndefined();

        const item = yield* toolItem(assistantMessageId);
        const transcript = yield* readTranscript(assistantMessageId);

        expect(item.id).toBe(transcriptItemId(assistantMessageId, 2));
        expect(before.preview).toMatchObject({ state: "input-available" });
        expect(item.preview).toMatchObject({
          type: "tool-createConnection",
          toolCallId: "call-1",
          state: "output-available",
        });
        expect(item.detail?.part).toMatchObject({
          state: "output-available",
          output: { toolkitSlug: "gmail", outcome: "cancelled" },
        });
        expect(transcript.parts[2]).toMatchObject({
          state: "output-available",
          output: { toolkitSlug: "gmail", outcome: "cancelled" },
        });
        expect(persisted.transcriptSummary).toMatchObject({ pendingClientTools: [] });
        expect(persisted.message).toStrictEqual({
          id: assistantMessageId,
          role: "assistant",
          parts: [],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a grantee with write access reject the pending prompt and recounts its chain",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const assistantMessageId = createId();
        const conversationId = yield* seedPendingConversation({
          message: pendingMultiChoiceMessage(assistantMessageId),
        });
        const before = yield* toolItem(assistantMessageId);

        yield* db.sharedMemberToMemberAgentConversation.create({
          data: {
            id: createId(),
            memberId: FABIA_MEMBER_ID,
            conversationId,
            permission: "readWrite",
            grantedById: BRUNO_MEMBER_ID,
          },
        });

        const result = yield* runMutator(aiClientToolMutators.rejectClientTool, {
          args: {
            conversationId,
            messageId: assistantMessageId,
            toolCallId: "call-1",
            toolName: "multiChoice",
          },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const item = yield* toolItem(assistantMessageId);
        const transcript = yield* readTranscript(assistantMessageId);

        expect(before.segment?.summary).toMatchObject({ itemCount: 1, questionCount: 0 });
        expect(item.segment?.summary).toMatchObject({
          chainOrdinal: 0,
          itemCount: 1,
          questionCount: 2,
        });
        expect(item.preview).toMatchObject({ state: "output-available" });
        expect(transcript.parts[0]).toMatchObject({ state: "output-available" });
        expect(transcript.row.transcriptSummary).toMatchObject({ pendingClientTools: [] });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "recounts every chain fact a fresh projection would and keeps the stored timing",
    Effect.fn(
      function* () {
        const assistantMessageId = createId();
        const conversationId = yield* seedPendingConversation({
          message: factsChainMessage(assistantMessageId, pendingChoice),
        });

        const result = yield* runMutator(aiClientToolMutators.rejectClientTool, {
          args: {
            conversationId,
            messageId: assistantMessageId,
            toolCallId: "call-1",
            toolName: "multiChoice",
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const item = yield* toolItem(assistantMessageId);
        const fresh = transcriptRows({
          conversationId,
          parentEvent: { id: "fresh", sortPath: "fresh" },
          message: factsChainMessage(
            assistantMessageId,
            Option.getOrThrow(cancelledClientToolPart(pendingChoice)),
          ),
          settled: true,
        });
        const chain = Array.findFirst(fresh.segments, ({ kind }) => kind === "chain");

        expect(item.segment?.summary).toStrictEqual(Option.getOrThrow(chain).summary);
        expect(item.segment?.summary).toMatchObject({
          startedAt: 1000,
          itemCount: 3,
          toolCalls: [{ slug: "GMAIL_SEND_EMAIL", count: 2 }],
          connectedSlugs: ["linear"],
          questionCount: 2,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "clears the pending summary even when the item detail is not loaded",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const assistantMessageId = createId();
        const conversationId = yield* seedPendingConversation({
          message: pendingConnectionMessage(assistantMessageId),
        });
        const before = yield* toolItem(assistantMessageId);

        yield* db.memberAgentConversationAssistantItemDetail.delete({
          where: { itemId: before.id },
        });

        const result = yield* runTransaction(
          aiClientToolMutators.rejectClientTool.effect({
            args: {
              conversationId,
              messageId: assistantMessageId,
              toolCallId: "call-1",
              toolName: "createConnection",
            },
            ctx: brunoContext,
          }),
        );
        const persisted = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
          where: { id: assistantMessageId },
        });
        const item = yield* toolItem(assistantMessageId);

        expect(result).toBe(persisted.updatedAt.getTime());
        expect(persisted.transcriptSummary).toMatchObject({ pendingClientTools: [] });
        expect(item.preview).toStrictEqual(before.preview);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a member without access",
    Effect.fn(
      function* () {
        const assistantMessageId = createId();
        const conversationId = yield* seedPendingConversation({
          message: pendingConnectionMessage(assistantMessageId),
        });

        const result = yield* runMutator(aiClientToolMutators.rejectClientTool, {
          args: {
            conversationId,
            messageId: assistantMessageId,
            toolCallId: "call-1",
            toolName: "createConnection",
          },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const transcript = yield* readTranscript(assistantMessageId);

        expect(transcript.parts[2]).toMatchObject({ state: "input-available" });
        expect(transcript.row.transcriptSummary).toMatchObject({
          pendingClientTools: [{ toolCallId: "call-1", type: "tool-createConnection" }],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "no-ops silently while a generation is active",
    Effect.fn(
      function* () {
        const assistantMessageId = createId();
        const conversationId = yield* seedPendingConversation({
          message: pendingConnectionMessage(assistantMessageId),
          ongoingStreamId: createId(),
        });

        const result = yield* runMutator(aiClientToolMutators.rejectClientTool, {
          args: {
            conversationId,
            messageId: assistantMessageId,
            toolCallId: "call-1",
            toolName: "createConnection",
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const transcript = yield* readTranscript(assistantMessageId);

        expect(transcript.parts[2]).toMatchObject({ state: "input-available" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "no-ops silently when the part is already resolved",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const assistantMessageId = createId();
        const conversationId = yield* seedPendingConversation({
          message: {
            id: assistantMessageId,
            parts: parts({
              ...pendingConnection,
              state: "output-available",
              output: { toolkitSlug: "gmail", outcome: "connected" },
            }),
          },
        });
        const before = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
          where: { id: assistantMessageId },
        });

        const result = yield* runTransaction(
          aiClientToolMutators.rejectClientTool.effect({
            args: {
              conversationId,
              messageId: assistantMessageId,
              toolCallId: "call-1",
              toolName: "createConnection",
            },
            ctx: brunoContext,
          }),
        );

        expect(result).toBeUndefined();

        const transcript = yield* readTranscript(assistantMessageId);

        expect(transcript.parts[0]).toMatchObject({
          state: "output-available",
          output: { toolkitSlug: "gmail", outcome: "connected" },
        });
        expect(transcript.row.updatedAt).toStrictEqual(before.updatedAt);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
