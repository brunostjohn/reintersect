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
  composerInputs: undefined as (() => { hasHistory: boolean }) | undefined,
}));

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
  useZeroQuery: (_query: unknown, options?: unknown) => ({
    get current() {
      return options === undefined ? undefined : controls.events?.();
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
