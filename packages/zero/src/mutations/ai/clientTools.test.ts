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
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator, runTransaction } from "#__test__/index";
import { aiClientToolMutators } from "#mutations/ai/clientTools";
import { rejectedClientToolMessage } from "#mutations/ai/messageParts";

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

const pendingConnectionMessage = (assistantMessageId: string, toolCallId: string) => ({
  id: assistantMessageId,
  role: "assistant" as const,
  parts: [
    { type: "step-start" as const },
    { type: "text" as const, text: "Let me connect that app.", state: "done" as const },
    {
      type: "tool-createConnection" as const,
      toolCallId,
      state: "input-available" as const,
      input: { toolkitSlug: "gmail", purpose: "read your inbox" },
    },
  ],
});

const pendingMultiChoiceMessage = (assistantMessageId: string, toolCallId: string) => ({
  id: assistantMessageId,
  role: "assistant" as const,
  parts: [
    {
      type: "tool-multiChoice" as const,
      toolCallId,
      state: "input-available" as const,
      input: { questions: [{ title: "Ship it?", replies: [] }, { title: "Deploy where?" }] },
    },
  ],
});

interface SeedPendingOptions {
  readonly message: object;
  readonly assistantMessageId: string;
  readonly ongoingStreamId?: string;
}

const seedPendingConversation = Effect.fn("test.seedPendingConversation")(function* ({
  message,
  assistantMessageId,
  ongoingStreamId,
}: SeedPendingOptions) {
  const db = yield* PrismaService;
  const conversationId = createId();
  const assistantEventId = createUlid(Date.now());

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Pending tool",
      eventCount: 1,
      messageCount: 1,
      ongoingStreamId: ongoingStreamId ?? null,
    },
  });

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId,
      message: message as PrismaJson.VercelAIUIMessage,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: assistantEventId, conversationId, sortPath: assistantEventId, assistantMessageId },
  });

  return conversationId;
});

const readMessage = Effect.fn("test.readMessage")(function* (assistantMessageId: string) {
  const db = yield* PrismaService;

  const row = yield* db.memberAgentConversationAssistantMessage
    .findFirst({ where: { id: assistantMessageId } })
    .pipe(Effect.andThen(Option.fromNullable));

  return row.message as { parts: Array<Record<string, unknown>> };
});

describe("rejectedClientToolMessage", () => {
  it("flips a pending createConnection part to the cancelled output", () => {
    const message = pendingConnectionMessage("message-1", "call-1");

    const rejected = rejectedClientToolMessage(message, {
      toolCallId: "call-1",
      toolName: "createConnection",
    });

    expect(Option.isSome(rejected)).toBe(true);

    const { parts } = Option.getOrThrow(rejected) as { parts: Array<Record<string, unknown>> };

    expect(parts[0]).toStrictEqual({ type: "step-start" });
    expect(parts[2]).toMatchObject({
      type: "tool-createConnection",
      toolCallId: "call-1",
      state: "output-available",
      input: { toolkitSlug: "gmail", purpose: "read your inbox" },
      output: { toolkitSlug: "gmail", outcome: "cancelled" },
    });
  });

  it("flips a pending multiChoice part to all-skipped answers", () => {
    const message = pendingMultiChoiceMessage("message-1", "call-1");

    const rejected = rejectedClientToolMessage(message, {
      toolCallId: "call-1",
      toolName: "multiChoice",
    });

    const { parts } = Option.getOrThrow(rejected) as { parts: Array<Record<string, unknown>> };

    expect(parts[0]).toMatchObject({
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
    const message = {
      ...pendingConnectionMessage("message-1", "call-1"),
      parts: [
        {
          type: "tool-createConnection",
          toolCallId: "call-1",
          state: "output-available",
          input: { toolkitSlug: "gmail" },
          output: { toolkitSlug: "gmail", outcome: "connected" },
        },
      ],
    };

    const rejected = rejectedClientToolMessage(message, {
      toolCallId: "call-1",
      toolName: "createConnection",
    });

    expect(Option.isNone(rejected)).toBe(true);
  });

  it("returns none when the tool call id does not match", () => {
    const message = pendingConnectionMessage("message-1", "call-1");

    const rejected = rejectedClientToolMessage(message, {
      toolCallId: "call-other",
      toolName: "createConnection",
    });

    expect(Option.isNone(rejected)).toBe(true);
  });

  it("returns none for a message without parts", () => {
    const rejected = rejectedClientToolMessage(
      { id: "message-1", role: "assistant" },
      {
        toolCallId: "call-1",
        toolName: "createConnection",
      },
    );

    expect(Option.isNone(rejected)).toBe(true);
  });
});

describe("[zero.client] ai.rejectClientTool", () => {
  it.effect(
    "persists the cancellation for the conversation owner",
    Effect.fn(
      function* () {
        const assistantMessageId = createId();
        const conversationId = yield* seedPendingConversation({
          message: pendingConnectionMessage(assistantMessageId, "call-1"),
          assistantMessageId,
        });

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
        const db = yield* PrismaService;
        const persisted = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
          where: { id: assistantMessageId },
        });

        expect(result).toBeTypeOf("number");
        expect(result).toBe(persisted.updatedAt.getTime());
        expect(
          yield* runTransaction(aiClientToolMutators.rejectClientTool.effect(options)),
        ).toBeUndefined();

        const message = yield* readMessage(assistantMessageId);

        expect(message.parts[2]).toMatchObject({
          state: "output-available",
          output: { toolkitSlug: "gmail", outcome: "cancelled" },
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a grantee with write access reject the pending prompt",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const assistantMessageId = createId();
        const conversationId = yield* seedPendingConversation({
          message: pendingMultiChoiceMessage(assistantMessageId, "call-1"),
          assistantMessageId,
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

        const message = yield* readMessage(assistantMessageId);

        expect(message.parts[0]).toMatchObject({ state: "output-available" });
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
          message: pendingConnectionMessage(assistantMessageId, "call-1"),
          assistantMessageId,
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

        const message = yield* readMessage(assistantMessageId);

        expect(message.parts[2]).toMatchObject({ state: "input-available" });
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
          message: pendingConnectionMessage(assistantMessageId, "call-1"),
          assistantMessageId,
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

        const message = yield* readMessage(assistantMessageId);

        expect(message.parts[2]).toMatchObject({ state: "input-available" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "no-ops silently when the part is already resolved",
    Effect.fn(
      function* () {
        const assistantMessageId = createId();
        const resolvedMessage = {
          id: assistantMessageId,
          role: "assistant" as const,
          parts: [
            {
              type: "tool-createConnection" as const,
              toolCallId: "call-1",
              state: "output-available" as const,
              input: { toolkitSlug: "gmail", purpose: "read your inbox" },
              output: { toolkitSlug: "gmail", outcome: "connected" as const },
            },
          ],
        };
        const conversationId = yield* seedPendingConversation({
          message: resolvedMessage,
          assistantMessageId,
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

        const message = yield* readMessage(assistantMessageId);

        expect(message.parts[0]).toMatchObject({
          state: "output-available",
          output: { toolkitSlug: "gmail", outcome: "connected" },
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
