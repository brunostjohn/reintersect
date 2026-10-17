import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { UIMessageChunk } from "ai";
import type { ConversationEventRow } from "$lib/components/agents/model/eventsToChatMessages";
import type { ConversationCore } from "./conversationCore.svelte";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, assert, expect, it, vi } from "vitest";
import { hasUncompactedHistory } from "$lib/components/agents/model";
import { turnStateFixture } from "$lib/story/turnStateFixtures";
import ConversationCoreFixture from "./ConversationCoreFixture.svelte";

interface RootAssistantRow {
  id: string;
  message: unknown;
  createdAt: number;
  persistedSteps: number;
  persistedParts: number;
  completedAt: number | null;
  transcriptSummary: unknown;
}

type RootEventRow = ConversationEventRow & { assistantMessage?: RootAssistantRow | null };

const controls = vi.hoisted(() => ({
  stopGeneration: vi.fn(),
  disposeTurns: vi.fn(),
  events: undefined as (() => readonly unknown[]) | undefined,
  conversation: undefined as (() => Record<string, unknown> | undefined) | undefined,
  composerInputs: undefined as
    | (() => { hasHistory: boolean; conversationType: string })
    | undefined,
  queueInputs: undefined as (() => { conversationType: string }) | undefined,
  rewriteInputs: undefined as (() => { regenerateSupported: boolean }) | undefined,
  turnsInputs: undefined as Record<string, () => unknown> | undefined,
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
    getAgentConversationOpenQueries: (
      options: Parameters<typeof actual.getAgentConversationOpenQueries>[0],
    ) => ({
      ...actual.getAgentConversationOpenQueries(options),
      conversation: controls.conversationQuery,
    }),
  };
});

vi.mock("$lib/components/agents/model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("$lib/components/agents/model")>();
  return { ...actual, hasUncompactedHistory: vi.fn(actual.hasUncompactedHistory) };
});

vi.mock("$lib/components/agents/turns", () => {
  class FakeConversationTurns {
    readonly lastUserMessageId = undefined;
    readonly lastAssistantMessageId = undefined;
    readonly isAwaitingUser = false;
    readonly tailRows = [];

    constructor(inputs: Record<string, () => unknown>) {
      controls.turnsInputs = inputs;
    }

    dispose() {
      controls.disposeTurns();
    }
  }

  return { ConversationTurns: FakeConversationTurns };
});

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-a" }),
}));
vi.mock("$lib/analytics/session", () => ({ currentAnalyticsSessionId: () => undefined }));
vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero-svelte")>()),
  useZero: () => ({ mutate: vi.fn() }),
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
vi.mock("$lib/components/agents/hooks", async () => {
  const { chatSkeletons } = await vi.importActual<
    typeof import("$lib/components/agents/hooks/chatSkeletons")
  >("$lib/components/agents/hooks/chatSkeletons");

  return {
    chatSkeletons,
    createComposerSend: (inputs: () => { hasHistory: boolean; conversationType: string }) => {
      controls.composerInputs = inputs;
      return {
        pendingMessages: [],
        reconcile: vi.fn(),
        hasPendingConversation: () => false,
      };
    },
    useConversationQueue: (inputs: () => { conversationType: string }) => {
      controls.queueInputs = inputs;
      return {};
    },
    useGenerationControl: () => ({ stop: controls.stopGeneration, isStopping: false }),
    useMessageFeedback: () => ({}),
    useTurnRewrite: (inputs: () => { regenerateSupported: boolean }) => {
      controls.rewriteInputs = inputs;
      return {};
    },
  };
});

const LAST_SEGMENT = {
  anchor: 2,
  kind: "text",
  complete: true,
  firstStepIndex: 0,
  lastStepIndex: 0,
  summary: null,
};

const userEvent: RootEventRow = {
  id: "user-event",
  sortPath: "a",
  userMessage: { id: "user-message", content: "Prompt", createdAt: 1 },
};

const assistantEvent = (overrides: Partial<RootAssistantRow> = {}): RootEventRow => ({
  id: "assistant-event",
  sortPath: "b",
  assistantMessage: {
    id: "assistant-message",
    message: { id: "assistant-message", role: "assistant", parts: [] },
    createdAt: 2,
    persistedSteps: 1,
    persistedParts: 3,
    completedAt: null,
    transcriptSummary: {
      lastSegment: LAST_SEGMENT,
      chainCount: 1,
      pendingClientTools: [],
      fileChangeFingerprints: [],
    },
    ...overrides,
  },
});

const PERSISTED = {
  parentEvent: { id: "assistant-event", sortPath: "b" },
  persistedSteps: 1,
  persistedParts: 3,
  lastSegment: LAST_SEGMENT,
  chainCount: 1,
  fileChangeFingerprints: [],
};

const openChainSummary = (lastStepIndex: number) => ({
  lastSegment: {
    anchor: 0,
    kind: "chain",
    complete: false,
    firstStepIndex: 0,
    lastStepIndex,
    summary: { startedAt: 1000, chainOrdinal: 0 },
  },
  chainCount: 1,
  pendingClientTools: [],
  fileChangeFingerprints: [],
});

const steeredReply = (overrides: Partial<RootAssistantRow> = {}) =>
  assistantEvent({
    persistedSteps: 1,
    persistedParts: 2,
    transcriptSummary: openChainSummary(0),
    ...overrides,
  });

const steerEvent: RootEventRow = {
  id: "steer-event",
  sortPath: "c",
  userMessage: { id: "steer-message", content: "Also check the calendar", createdAt: 3 },
};

const reasoningStep = (startedAt: number, heading: string) => [
  { type: "step-start", startedAt },
  { type: "reasoning", state: "done", text: `**${heading}**` },
];

const renderCore = ({ id }: { id?: string }) => {
  const captured: { core?: ConversationCore } = {};
  const view = render(ConversationCoreFixture, {
    id,
    oncore: (instance) => {
      captured.core = instance;
    },
  });
  const { core } = captured;
  assert(core);

  return { core, view };
};

const mountCore = (id = "conversation-a") => renderCore({ id });

afterEach(() => {
  controls.conversation = undefined;
  controls.events = undefined;
  controls.replay = [];
});

it("disposes the old route session, the current session, and the turns on owner unmount without stopping generation", async () => {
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
  expect(controls.disposeTurns).toHaveBeenCalledTimes(1);
  expect(controls.stopGeneration).not.toHaveBeenCalled();
});

it("reuses the history predicate across composer reads and refreshes it when root events change", async () => {
  const state = $state<{ events: ConversationEventRow[] }>({ events: [] });
  controls.events = () => state.events;
  const view = render(ConversationCoreFixture, { id: "conversation-a", oncore: () => {} });
  const { composerInputs } = controls;
  assert(composerInputs);
  vi.mocked(hasUncompactedHistory).mockClear();

  for (const _ of Array.from({ length: 20 })) expect(composerInputs().hasHistory).toBe(false);

  expect(hasUncompactedHistory).toHaveBeenCalledTimes(1);
  state.events = [userEvent];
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
        updatedAt: 2,
        data: { status: "done", summary: "Compacted", durationMs: 1 },
      },
    },
    ...state.events,
  ];
  flushSync();
  expect(composerInputs().hasHistory).toBe(false);
  expect(hasUncompactedHistory).toHaveBeenCalledTimes(3);
  await view.unmount();
});

it("seeds the chat with plain id and role skeletons of the root messages", async () => {
  controls.events = () => [assistantEvent(), userEvent];
  const { core, view } = mountCore();

  expect(core.session.chat.messages).toStrictEqual([
    { id: "user-message", role: "user", parts: [] },
    { id: "assistant-message", role: "assistant", parts: [] },
  ]);
  expect(() => structuredClone(core.session.chat.messages)).not.toThrow();
  await view.unmount();
});

it("feeds each assistant turn's persisted state to the live turns", async () => {
  const state = $state<{ events: RootEventRow[] }>({ events: [userEvent] });
  controls.events = () => state.events;
  const { core, view } = mountCore();
  const setPersisted = vi.spyOn(core.session.live, "setPersisted");

  state.events = [assistantEvent(), userEvent];
  flushSync();

  expect(setPersisted).toHaveBeenCalledWith("assistant-message", PERSISTED);

  state.events = [assistantEvent({ persistedSteps: 2, persistedParts: 5 }), userEvent];
  flushSync();

  expect(setPersisted).toHaveBeenLastCalledWith("assistant-message", {
    ...PERSISTED,
    persistedSteps: 2,
    persistedParts: 5,
  });
  await view.unmount();
});

it("keeps a steered reply's chain counts exact as it persists after the steer lands", async () => {
  const state = $state<{ events: RootEventRow[] }>({ events: [steeredReply(), userEvent] });
  controls.events = () => state.events;
  const { core, view } = mountCore("conversation-steer");
  const { live } = core.session;
  const reply = {
    id: "assistant-message",
    role: "assistant",
    parts: [
      ...reasoningStep(1000, "Planning"),
      ...reasoningStep(4000, "Searching"),
      ...reasoningStep(5000, "Checking"),
    ],
  } as unknown as AgentUIMessage;

  flushSync();
  live.flush([reply]);

  expect(live.openChainPatch("assistant-message", 0)?.added.itemCount).toBe(2);

  state.events = [
    steerEvent,
    steeredReply({ persistedSteps: 2, persistedParts: 4, transcriptSummary: openChainSummary(1) }),
    userEvent,
  ];
  flushSync();

  expect(live.liveItems("assistant-message", 0).map(({ key }) => key)).toStrictEqual([
    "assistant-message:5",
  ]);
  expect(live.openChainPatch("assistant-message", 0)?.added.itemCount).toBe(1);

  state.events = [
    steerEvent,
    steeredReply({
      persistedSteps: 3,
      persistedParts: 6,
      completedAt: 9,
      transcriptSummary: openChainSummary(2),
    }),
    userEvent,
  ];
  flushSync();

  expect(live.liveItems("assistant-message", 0)).toHaveLength(0);
  expect(live.openChainPatch("assistant-message", 0)).toBeUndefined();
  await view.unmount();
});

it("hands the turns the root events and the live turns of the current session", async () => {
  controls.events = () => [assistantEvent(), userEvent];
  const { core, view } = mountCore();
  const { turnsInputs } = controls;
  assert(turnsInputs);

  expect(turnsInputs.conversationId?.()).toBe("conversation-a");
  expect(turnsInputs.live?.()).toBe(core.session.live);
  expect(turnsInputs.rootEvents?.()).toMatchObject([
    { id: "user-event" },
    { id: "assistant-event" },
  ]);
  expect(turnsInputs.chatStatus?.()).toBe("ready");
  await view.unmount();
});

it("resumes an in-flight reply from its persisted step, recording that state before resuming", async () => {
  controls.conversation = () => ({
    id: "conversation-a",
    ...turnStateFixture({ id: "conversation-a", ongoingStreamId: "stream-1" }),
  });
  controls.events = () => [assistantEvent(), userEvent];
  controls.replay = [
    { type: "start", messageId: "assistant-message" },
    {
      type: "data-streamCursor",
      transient: true,
      data: { messageId: "assistant-message", step: 1, partIndex: 3 },
    },
    { type: "start-step" },
    { type: "text-start", id: "replayed" },
    { type: "text-delta", id: "replayed", delta: "Resumed text" },
    { type: "text-end", id: "replayed" },
    { type: "finish-step" },
    { type: "finish" },
  ] satisfies UIMessageChunk[];
  const { core, view } = mountCore();
  const setPersisted = vi.spyOn(core.session.live, "setPersisted");
  const resumeStream = vi.spyOn(core.session.chat, "resumeStream");

  core.session.attachToStream();
  await vi.waitFor(() => expect(core.session.isAttachedToStream).toBe(false));

  const trailing = core.session.chat.messages.at(-1) as AgentUIMessage;
  const texts = trailing.parts.flatMap((part) => (part.type === "text" ? [part.text] : []));

  expect(setPersisted).toHaveBeenCalledWith("assistant-message", PERSISTED);
  expect(setPersisted.mock.invocationCallOrder[0]).toBeLessThan(
    resumeStream.mock.invocationCallOrder[0] ?? 0,
  );
  expect(core.session.chat.messages.map(({ id }) => id)).toEqual([
    "user-message",
    "assistant-message",
  ]);
  expect(trailing.id).toBe("assistant-message");
  expect(texts).toEqual(["Resumed text"]);
  await view.unmount();
});

it("treats a trailing reply as landed once its root row completes", async () => {
  const state = $state<{ events: RootEventRow[] }>({ events: [assistantEvent(), userEvent] });
  controls.conversation = () => ({
    id: "conversation-a",
    ...turnStateFixture({ id: "conversation-a" }),
  });
  controls.events = () => state.events;
  const { core, view } = mountCore();

  await vi.waitFor(() =>
    expect(core.session.live.trailing).toMatchObject({
      id: "assistant-message",
      role: "assistant",
    }),
  );
  expect(core.transportRetryable).toBe(true);

  state.events = [assistantEvent({ completedAt: 5 }), userEvent];
  flushSync();
  expect(core.transportRetryable).toBe(false);
  await view.unmount();
});

it("runs a new conversation on its chosen agent until the row exists, then follows the row", async () => {
  const row = $state<{ current: Record<string, unknown> | undefined }>({ current: undefined });
  controls.conversation = () => row.current;
  const { core, view } = renderCore({});

  expect(core.conversationType).toBe("reintersect");
  expect(core.agentLocked).toBe(false);
  expect(core.capabilities).toBe(AGENT_CAPABILITIES.reintersect);

  core.session.setAgentOverride("claudeCode");
  flushSync();
  expect(core.conversationType).toBe("claudeCode");
  expect(core.capabilities).toBe(AGENT_CAPABILITIES.claudeCode);
  expect(controls.composerInputs?.().conversationType).toBe("claudeCode");
  expect(controls.queueInputs?.().conversationType).toBe("claudeCode");
  expect(controls.rewriteInputs?.().regenerateSupported).toBe(false);
  expect(core.agentLocked).toBe(false);

  core.session.handleConversationCreated("conversation-new");
  flushSync();
  expect(core.agentLocked).toBe(true);
  expect(core.conversationType).toBe("claudeCode");

  core.session.handleConversationCreateFailed();
  flushSync();
  expect(core.agentLocked).toBe(false);

  core.session.handleConversationCreated("conversation-new");
  row.current = { id: "conversation-new", conversationType: "codex" };
  flushSync();
  expect(core.conversationType).toBe("codex");
  expect(core.agentLocked).toBe(true);
  expect(core.capabilities).toBe(AGENT_CAPABILITIES.codex);
  await view.unmount();
});

it("ignores a row that belongs to another conversation", async () => {
  controls.conversation = () => ({ id: "conversation-other", conversationType: "codex" });
  const { core, view } = mountCore();

  expect(core.conversationType).toBe("reintersect");
  await view.unmount();
});

it("hides every agent-specific control of an existing conversation until its row loads", async () => {
  const row = $state<{ current: Record<string, unknown> | undefined }>({ current: undefined });
  controls.conversation = () => row.current;
  const { core, view } = mountCore();

  expect(core.capabilities).toMatchObject({
    edit: false,
    regenerate: false,
    compact: false,
    copy: false,
    activity: false,
    steer: true,
  });
  expect(controls.rewriteInputs?.().regenerateSupported).toBe(false);

  row.current = { id: "conversation-a", conversationType: "reintersect" };
  flushSync();
  expect(core.capabilities).toBe(AGENT_CAPABILITIES.reintersect);
  expect(controls.rewriteInputs?.().regenerateSupported).toBe(true);
  await view.unmount();
});

it("drops a model the chosen agent cannot run instead of sending it", async () => {
  const { core, view } = renderCore({});

  core.session.setModelOverrides("gpt-codex", "OpenAICodex", "medium");
  flushSync();
  expect(core.modelId).toBe("gpt-codex");
  expect(core.modelVendor).toBe("OpenAICodex");

  core.session.setAgentOverride("claudeCode");
  flushSync();
  expect(core.modelId).toBeUndefined();
  expect(core.modelVendor).toBeUndefined();

  core.session.setModelOverrides("claude-opus", "AnthropicClaudeCode", "high");
  flushSync();
  expect(core.modelId).toBe("claude-opus");
  expect(core.modelVendor).toBe("AnthropicClaudeCode");
  await view.unmount();
});
