import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { UIMessageChunk } from "ai";
import type { ConversationEventRow } from "$lib/components/agents/model/eventsToChatMessages";
import type { ConversationCore } from "./conversationCore.svelte";
import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { assert, expect, it, vi } from "vitest";
import { hasUncompactedHistory } from "$lib/components/agents/model";
import ConversationCoreFixture from "./ConversationCoreFixture.svelte";

const controls = vi.hoisted(() => ({
  stopGeneration: vi.fn(),
  events: undefined as (() => readonly ConversationEventRow[]) | undefined,
  conversation: undefined as (() => Record<string, unknown>) | undefined,
  composerInputs: undefined as (() => { hasHistory: boolean }) | undefined,
  conversationQuery: { name: "conversation" },
  replay: [] as unknown[],
}));

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();

  class ReplayTransport {
    sendMessages() {
      return Promise.reject(new Error("unexpected send"));
    }

    reconnectToStream() {
      return Promise.resolve(
        new ReadableStream({
          start(controller) {
            for (const chunk of controls.replay) controller.enqueue(chunk);
            controller.close();
          },
        }),
      );
    }
  }

  return { ...actual, DefaultChatTransport: ReplayTransport };
});

vi.mock("@reintersect/zero", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@reintersect/zero")>();

  return {
    ...actual,
    queries: {
      ...actual.queries,
      ai: { ...actual.queries.ai, conversation: () => controls.conversationQuery },
    },
  };
});

vi.mock("$lib/components/agents/model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("$lib/components/agents/model")>();
  return { ...actual, hasUncompactedHistory: vi.fn(actual.hasUncompactedHistory) };
});

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-a" }),
}));
vi.mock("$lib/analytics/session", () => ({ currentAnalyticsSessionId: () => undefined }));
vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero-svelte")>()),
  useZeroQuery: (query: () => unknown, options?: unknown) => ({
    get current() {
      if (options !== undefined) return controls.events?.();

      return query() === controls.conversationQuery ? controls.conversation?.() : undefined;
    },
    complete: false,
    stale: false,
    notFound: false,
  }),
}));
vi.mock("$lib/components/agents/hooks", () => ({
  createComposerSend: (inputs: () => { hasHistory: boolean }) => {
    controls.composerInputs = inputs;
    return {
      pendingMessages: [],
      reconcile: vi.fn(),
      hasPendingConversation: () => false,
    };
  },
  useConversationQueue: () => ({}),
  useGenerationControl: () => ({ stop: controls.stopGeneration, isStopping: false }),
  useMessageFeedback: () => ({}),
  useTurnRewrite: () => ({}),
}));

it("disposes the old route session and the current session on owner unmount without stopping generation", async () => {
  const captured: { core?: ConversationCore } = {};
  const view = render(ConversationCoreFixture, {
    id: "conversation-a",
    oncore: (instance) => {
      captured.core = instance;
    },
  });
  const { core } = captured;
  assert(core);
  const first = core.session;
  const firstDispose = vi.spyOn(first, "dispose");
  const firstStop = vi.spyOn(first.chat, "stop");

  await view.rerender({ id: "conversation-b" });
  flushSync();
  const second = core.session;
  expect(second).not.toBe(first);
  expect(second.routeId).toBe("conversation-b");
  expect(firstDispose).toHaveBeenCalledTimes(1);
  expect(firstStop).toHaveBeenCalledTimes(1);
  const secondDispose = vi.spyOn(second, "dispose");
  const secondStop = vi.spyOn(second.chat, "stop");

  await view.unmount();
  expect(secondDispose).toHaveBeenCalledTimes(1);
  expect(secondStop).toHaveBeenCalledTimes(1);
  expect(firstDispose).toHaveBeenCalledTimes(1);
  expect(controls.stopGeneration).not.toHaveBeenCalled();
});

it("reuses the history predicate across composer reads and refreshes it when synced events change", async () => {
  const state = $state<{ events: ConversationEventRow[] }>({ events: [] });
  controls.events = () => state.events;
  const view = render(ConversationCoreFixture, { id: "conversation-a", oncore: () => {} });
  const { composerInputs } = controls;
  assert(composerInputs);
  vi.mocked(hasUncompactedHistory).mockClear();

  for (const _ of Array.from({ length: 20 })) expect(composerInputs().hasHistory).toBe(false);

  expect(hasUncompactedHistory).toHaveBeenCalledTimes(1);
  state.events = [
    {
      id: "user-event",
      sortPath: "a",
      userMessage: { id: "user-message", content: "Prompt", createdAt: 1 },
    },
  ];
  flushSync();
  expect(composerInputs().hasHistory).toBe(true);
  expect(composerInputs().hasHistory).toBe(true);
  expect(hasUncompactedHistory).toHaveBeenCalledTimes(2);
  state.events = [
    {
      id: "compaction-event",
      sortPath: "b",
      systemEvent: {
        id: "compaction",
        kind: "compaction",
        actorId: null,
        createdAt: 2,
        data: { status: "done", summary: "Compacted", durationMs: 1 },
      },
    },
    ...state.events,
  ];
  flushSync();
  expect(composerInputs().hasHistory).toBe(false);
  expect(hasUncompactedHistory).toHaveBeenCalledTimes(3);
  await view.unmount();
  controls.events = undefined;
});

it("resumes an in-flight checkpointed reply from its placeholder without duplicating parts", async () => {
  const checkpointed = {
    id: "assistant-message",
    role: "assistant",
    parts: [
      { type: "step-start", startedAt: 1000 },
      { type: "text", text: "Checkpointed text", state: "done" },
    ],
    metadata: { timing: { startedAt: 1000, steps: [] }, traceId: "stream-1" },
  };
  controls.conversation = () => ({ id: "conversation-a", ongoingStreamId: "stream-1" });
  controls.events = () => [
    {
      id: "assistant-event",
      sortPath: "b",
      assistantMessage: { id: "assistant-message", message: checkpointed, createdAt: 2 },
    },
    {
      id: "user-event",
      sortPath: "a",
      userMessage: { id: "user-message", content: "Prompt", createdAt: 1 },
    },
  ];
  controls.replay = [
    { type: "start", messageId: "assistant-message" },
    { type: "start-step" },
    { type: "text-start", id: "replayed" },
    { type: "text-delta", id: "replayed", delta: "Checkpointed text" },
    { type: "text-end", id: "replayed" },
    { type: "finish-step" },
    { type: "finish" },
  ] satisfies UIMessageChunk[];
  const captured: { core?: ConversationCore } = {};
  const view = render(ConversationCoreFixture, {
    id: "conversation-a",
    oncore: (instance) => {
      captured.core = instance;
    },
  });
  const { core } = captured;
  assert(core);

  core.session.attachToStream();
  await vi.waitFor(() => expect(core.session.isAttachedToStream).toBe(false));

  const trailing = core.session.chat.messages.at(-1) as AgentUIMessage;
  const texts = trailing.parts.flatMap((part) => (part.type === "text" ? [part.text] : []));

  expect(trailing.id).toBe("assistant-message");
  expect(texts).toEqual(["Checkpointed text"]);
  await view.unmount();
  controls.conversation = undefined;
  controls.events = undefined;
  controls.replay = [];
});
