import type { AssistantMessageRow } from "$lib/components/agents/model";
import type { ConversationTurnsInputs } from "./types";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConversationTurnView } from "./turnView.svelte";

vi.mock("$lib/hooks/useWorkingLine.svelte", () => ({
  useWorkingLine: () => ({ lineFor: () => ({ id: "line" }) }),
}));

const MESSAGE_ID = "assistant1";

const INPUTS: ConversationTurnsInputs = {
  conversationId: () => "conversation1",
  rootEvents: () => [],
  live: () => undefined,
  chatStatus: () => "ready",
  turnSettled: () => true,
  isCompactionPending: () => false,
  pendingMessages: () => [],
};

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

const rowWith = (metadata: unknown) =>
  ({
    id: MESSAGE_ID,
    message: { id: MESSAGE_ID, role: "assistant", parts: [], metadata },
    createdAt: 1,
    persistedSteps: 0,
    transcriptSummary: null,
  }) as unknown as AssistantMessageRow;

const mountView = (initial: unknown) => {
  const source = $state({ row: rowWith(initial) });
  const holder: { view?: ConversationTurnView } = {};

  cleanups.push(
    $effect.root(() => {
      holder.view = new ConversationTurnView({
        messageId: MESSAGE_ID,
        inputs: INPUTS,
        isLatest: () => true,
        message: () => source.row,
        continuesBelow: () => false,
      });
    }),
  );

  if (holder.view === undefined) throw new Error("The turn view never mounted");

  return {
    view: holder.view,
    update: (metadata: unknown) => {
      source.row = rowWith(metadata);
      flushSync();
    },
  };
};

const STEPS = [{ startedAt: 1000, finishedAt: 2000 }];

describe("ConversationTurnView tool timing", () => {
  it("reads each tool's timing from the message metadata", () => {
    const tools = {
      toolu_read: { startedAt: 1100, finishedAt: 1400 },
      toolu_agent: { startedAt: 1200 },
    };
    const { view } = mountView({ timing: { startedAt: 1000, steps: STEPS, tools } });

    expect(view.toolTiming).toStrictEqual(tools);
    expect(view.timing?.steps).toStrictEqual(STEPS);
  });

  it("has no tool timing when the turn recorded none", () => {
    const { view, update } = mountView({ timing: { startedAt: 1000, steps: STEPS } });

    expect(view.toolTiming).toBeUndefined();
    expect(view.timing?.startedAt).toBe(1000);

    update({
      timing: { startedAt: 1000, steps: STEPS, tools: { toolu_late: { startedAt: 1500 } } },
    });

    expect(view.toolTiming).toStrictEqual({ toolu_late: { startedAt: 1500 } });
  });

  it("drops the tool timing with the rest of a turn that has no timing", () => {
    const { view } = mountView({});

    expect(view.timing).toBeUndefined();
    expect(view.toolTiming).toBeUndefined();
  });
});
