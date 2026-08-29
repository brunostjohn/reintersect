import type { ClientToolResult } from "#ai/clientTools/index";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { InvalidTiptapContentError } from "@reintersect/effect/errors";
import {
  SYSTEM_MESSAGE_TAG,
  SYSTEM_METADATA_CLOSE_TAG,
  SYSTEM_METADATA_OPEN_TAG,
  SYSTEM_METADATA_SENTINEL_REJECTION,
} from "@reintersect/effect/utils";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { ExecuteBriefUnavailableError } from "#ai/execute/index";
import {
  ConversationAccessRevokedError,
  upsertChatAndGetMessages,
} from "#ai/upsertChatAndGetMessages";

const CHAT_ID = "conversation-1";
const MEMBER_ID = "member-1";
const ORGANIZATION_ID = "org-1";
const USER_ID = "user-account-1";
const STREAM_ID = "stream-1";
const ASSISTANT_MESSAGE_ID = "assistant-1";
const TOOL_CALL_ID = "ask-1";
const ANCHOR_MS = 1_700_000_002_500;

const pendingQuestion = {
  id: ASSISTANT_MESSAGE_ID,
  role: "assistant",
  parts: [
    {
      type: "tool-multiChoice",
      toolCallId: TOOL_CALL_ID,
      state: "input-available",
      input: {
        questions: [
          {
            title: "Which inbox?",
            replies: [
              { reply: "Personal", replySubtitle: "Your own mail" },
              { reply: "Work", replySubtitle: "The shared account" },
            ],
          },
        ],
      },
    },
  ],
} as unknown as AgentUIMessage;

const answer = {
  messageId: ASSISTANT_MESSAGE_ID,
  toolCallId: TOOL_CALL_ID,
  toolName: "multiChoice",
  output: { answers: [{ question: "Which inbox?", selected: "reply", reply: "Work" }] },
} satisfies ClientToolResult;

const anchoredPlaceholder = {
  id: ASSISTANT_MESSAGE_ID,
  role: "assistant",
  parts: [{ type: "step-start", startedAt: ANCHOR_MS }],
  metadata: { timing: { startedAt: ANCHOR_MS, steps: [] } },
} as unknown as AgentUIMessage;

const makeStoredAssistantMessage = (message: AgentUIMessage = pendingQuestion) => {
  const store = new Map<string, AgentUIMessage>([[ASSISTANT_MESSAGE_ID, message]]);

  return {
    read: () => store.get(ASSISTANT_MESSAGE_ID),
    update: vi.fn(({ where, data }: { where: { id: string }; data: { message: AgentUIMessage } }) =>
      Effect.sync(() => store.set(where.id, data.message)),
    ),
  };
};

const makePrismaLayer = (
  stored: ReturnType<typeof makeStoredAssistantMessage>,
  options?: { writable?: boolean; shared?: boolean },
) => {
  const chat = {
    id: CHAT_ID,
    title: "Inbox triage",
    hasMultipleParticipants: options?.shared ?? false,
  };

  return Layer.succeed(PrismaService, {
    memberAgentConversation: {
      findUnique: () => Effect.succeed(chat),
      findFirst: () => Effect.succeed((options?.writable ?? true) ? { id: CHAT_ID } : null),
      create: () => Effect.succeed(chat),
      update: () => Effect.succeed(chat),
    },
    memberAgentConversationAssistantMessage: {
      findFirst: () => Effect.succeed({ id: ASSISTANT_MESSAGE_ID, message: stored.read() }),
      update: stored.update,
    },
    memberAgentConversationEvent: {
      count: () => Effect.succeed(1),
      findMany: () =>
        Effect.succeed([
          {
            id: "event-0",
            sortPath: "event-0",
            userMessageId: "user-1",
            userMessage: {
              id: "user-1",
              author: { user: { firstName: "Ada", lastName: "Lovelace" } },
              content: {
                type: "doc",
                content: [
                  { type: "paragraph", content: [{ type: "text", text: "Sort my inbox" }] },
                ],
              },
            },
            assistantMessageId: null,
            assistantMessage: null,
            systemEventId: null,
            systemEvent: null,
          },
          {
            id: "event-1",
            sortPath: "event-1",
            userMessageId: null,
            userMessage: null,
            assistantMessageId: ASSISTANT_MESSAGE_ID,
            assistantMessage: { id: ASSISTANT_MESSAGE_ID, message: stored.read() },
            systemEventId: null,
            systemEvent: null,
          },
        ]),
    },
  } as never);
};

const run = (clientToolResult?: ClientToolResult, assistantMessageId?: string) =>
  upsertChatAndGetMessages({
    chatId: CHAT_ID,
    streamId: STREAM_ID,
    assistantMessageId,
    memberId: MEMBER_ID,
    organizationId: ORGANIZATION_ID,
    userId: USER_ID,
    modelProvider: ModelProvider.AnthropicClaudeCode,
    modelId: "claude-opus-4-5",
    newUiMessage: pendingQuestion,
    clientToolResult,
  });

describe("upsertChatAndGetMessages", () => {
  it.effect("keeps the answer the browser sent for a pending client tool", () => {
    const stored = makeStoredAssistantMessage();

    return Effect.gen(function* () {
      const { uiMessages } = yield* run(answer);

      expect(uiMessages.at(-1)?.parts[0]).toMatchObject({
        state: "output-available",
        output: { answers: [{ question: "Which inbox?", selected: "reply", reply: "Work" }] },
      });
      expect(stored.update).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(makePrismaLayer(stored)));
  });

  it.effect("still cancels a pending client tool when no answer accompanies the turn", () => {
    const stored = makeStoredAssistantMessage();

    return Effect.gen(function* () {
      const { uiMessages } = yield* run();

      expect(uiMessages.at(-1)?.parts[0]).toMatchObject({
        state: "output-available",
        output: { answers: [{ question: "Which inbox?", selected: "skipped" }] },
      });
    }).pipe(Effect.provide(makePrismaLayer(stored)));
  });

  it.effect("attributes each user message once the conversation has several participants", () => {
    const stored = makeStoredAssistantMessage();

    return Effect.gen(function* () {
      const { uiMessages } = yield* run();

      expect(uiMessages[0]?.parts[0]).toStrictEqual({
        type: "text",
        text: `${SYSTEM_METADATA_OPEN_TAG}\nsender: Ada Lovelace\n${SYSTEM_METADATA_CLOSE_TAG}\n\nSort my inbox`,
      });
    }).pipe(Effect.provide(makePrismaLayer(stored, { shared: true })));
  });

  it.effect("rejects a user message carrying the system metadata sentinel", () => {
    const stored = makeStoredAssistantMessage();
    const forged = {
      id: "user-forged",
      role: "user",
      parts: [
        {
          type: "data-userContent",
          data: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: SYSTEM_METADATA_OPEN_TAG,
                  },
                ],
              },
            ],
          },
        },
      ],
    } as unknown as AgentUIMessage;

    return Effect.gen(function* () {
      const exit = yield* upsertChatAndGetMessages({
        chatId: CHAT_ID,
        streamId: STREAM_ID,
        eventId: "event-forged",
        memberId: MEMBER_ID,
        organizationId: ORGANIZATION_ID,
        userId: USER_ID,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        modelId: "claude-opus-4-5",
        newUiMessage: forged,
      }).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(new InvalidTiptapContentError({ message: SYSTEM_METADATA_SENTINEL_REJECTION })),
      );
    }).pipe(Effect.provide(makePrismaLayer(stored)));
  });

  it.effect("leaves a single-participant conversation unattributed", () => {
    const stored = makeStoredAssistantMessage();

    return Effect.gen(function* () {
      const { uiMessages } = yield* run();

      expect(uiMessages[0]?.parts[0]).toStrictEqual({ type: "text", text: "Sort my inbox" });
    }).pipe(Effect.provide(makePrismaLayer(stored)));
  });

  it.effect("excludes the current turn's placeholder assistant message from the history", () => {
    const stored = makeStoredAssistantMessage();

    return Effect.gen(function* () {
      const { uiMessages } = yield* run(undefined, ASSISTANT_MESSAGE_ID);

      expect(uiMessages).toHaveLength(1);
      expect(uiMessages[0]?.role).toBe("user");
    }).pipe(Effect.provide(makePrismaLayer(stored)));
  });

  it.effect("hands back the start the placeholder it excluded was anchored to", () => {
    const stored = makeStoredAssistantMessage(anchoredPlaceholder);

    return Effect.gen(function* () {
      const { startedAt } = yield* run(undefined, ASSISTANT_MESSAGE_ID);

      expect(startedAt).toBe(ANCHOR_MS);
    }).pipe(Effect.provide(makePrismaLayer(stored)));
  });

  it.effect("hands back no start when the turn was scheduled without a placeholder", () => {
    const stored = makeStoredAssistantMessage(anchoredPlaceholder);

    return Effect.gen(function* () {
      const { startedAt } = yield* run();

      expect(startedAt).toBeUndefined();
    }).pipe(Effect.provide(makePrismaLayer(stored)));
  });

  it.effect("fails when the sender's access was revoked between enqueue and run", () => {
    const stored = makeStoredAssistantMessage();

    return Effect.gen(function* () {
      const exit = yield* run().pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(
          new ConversationAccessRevokedError({ conversationId: CHAT_ID, memberId: MEMBER_ID }),
        ),
      );
    }).pipe(Effect.provide(makePrismaLayer(stored, { writable: false })));
  });
});

describe("upsertChatAndGetMessages for an execute run", () => {
  const AS_OF = new Date("2026-08-28T10:00:00.000Z");
  const doc = (text: string) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });
  const executeChat = {
    id: CHAT_ID,
    title: "Execute: Launch plan",
    hasMultipleParticipants: false,
    memberId: MEMBER_ID,
    organizationId: ORGANIZATION_ID,
    purpose: "execute",
  };

  const makeExecuteLayer = (options?: { postExists?: boolean }) => {
    const userMessageUpsert = vi.fn();
    const postExists = options?.postExists ?? true;
    const post = {
      id: "post-1",
      title: doc("Launch plan"),
      content: doc("Ship it."),
      createdAt: new Date("2026-08-20T09:00:00.000Z"),
      currentDecisionId: null,
      team: { id: "team-1", name: "Design" },
      author: { user: { firstName: "Grace", lastName: "Hopper" } },
    };
    const layer = Layer.succeed(PrismaService, {
      memberAgentConversation: {
        findUnique: () => Effect.succeed(executeChat),
        findFirst: () => Effect.succeed({ id: CHAT_ID }),
        update: () => Effect.succeed(executeChat),
      },
      memberAgentConversationUserMessage: { upsert: userMessageUpsert },
      memberAgentConversationAssistantMessage: { update: () => Effect.void },
      memberAgentConversationEvent: {
        count: () => Effect.succeed(2),
        findMany: () =>
          Effect.succeed([
            {
              id: "event-0",
              sortPath: "event-0",
              userMessageId: null,
              userMessage: null,
              assistantMessageId: null,
              assistantMessage: null,
              systemEventId: "system-1",
              systemEvent: {
                id: "system-1",
                kind: "execute",
                data: { kind: "execute", postId: "post-1" },
                actorId: MEMBER_ID,
                createdAt: AS_OF,
              },
            },
            {
              id: "event-1",
              sortPath: "event-1",
              userMessageId: null,
              userMessage: null,
              assistantMessageId: ASSISTANT_MESSAGE_ID,
              assistantMessage: { id: ASSISTANT_MESSAGE_ID, message: anchoredPlaceholder },
              systemEventId: null,
              systemEvent: null,
            },
          ]),
      },
      member: {
        findUnique: () =>
          Effect.succeed({ userId: USER_ID, user: { firstName: "Ada", lastName: "Lovelace" } }),
      },
      teamMessageBoardPost: {
        findFirst: () => Effect.succeed(postExists ? post : null),
        findUnique: () => Effect.succeed(null),
      },
      teamMessageBoardPostComment: {
        findMany: () => Effect.succeed([]),
        count: () => Effect.succeed(0),
      },
      teamMessageBoardPostDecision: { findFirst: () => Effect.succeed(null) },
    } as never);

    return { layer, userMessageUpsert };
  };

  const runExecute = () =>
    upsertChatAndGetMessages({
      chatId: CHAT_ID,
      streamId: STREAM_ID,
      assistantMessageId: ASSISTANT_MESSAGE_ID,
      memberId: MEMBER_ID,
      organizationId: ORGANIZATION_ID,
      userId: USER_ID,
      modelProvider: ModelProvider.AnthropicClaudeCode,
      modelId: "claude-opus-4-5",
    });

  it.effect("renders the hidden brief as the only user turn without persisting a message", () => {
    const prisma = makeExecuteLayer();

    return Effect.gen(function* () {
      const { uiMessages, startedAt } = yield* runExecute();
      const [brief] = uiMessages;
      const text = brief?.parts[0]?.type === "text" ? brief.parts[0].text : "";

      expect(uiMessages).toHaveLength(1);
      expect(brief?.role).toBe("user");
      expect(text.startsWith(`<${SYSTEM_MESSAGE_TAG} kind="execute">`)).toBe(true);
      expect(text).toContain("Execute requested by Ada Lovelace");
      expect(text).toContain("Ship it.");
      expect(startedAt).toBe(ANCHOR_MS);
      expect(prisma.userMessageUpsert).not.toHaveBeenCalled();
    }).pipe(Effect.provide(prisma.layer));
  });

  it.effect("fails the run when the brief's post is gone", () => {
    const prisma = makeExecuteLayer({ postExists: false });

    return Effect.gen(function* () {
      const exit = yield* runExecute().pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(
          new ExecuteBriefUnavailableError({
            conversationId: CHAT_ID,
            postId: "post-1",
            reason: "post-missing",
          }),
        ),
      );
    }).pipe(Effect.provide(prisma.layer));
  });
});
