/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentEvent, AgentTurnContext } from "@/components/agents/types";
import type { LiveAnchor } from "@/lib/agents/liveParts";
import type { TurnEntry } from "@/lib/agents/transcriptEntries";
import { turnViewOf } from "./turnView";
import { stableTurnView } from "./turnViewCache";

jest.mock("./turnView", () => ({
  turnViewOf: jest.fn(() => ({ built: Symbol("view") })),
}));

const buildView = jest.mocked(turnViewOf);

const NO_ANCHORS: readonly LiveAnchor[] = [];

const turnContext = (
  liveById: ReadonlyMap<string, AgentUIMessage> = new Map(),
): AgentTurnContext => ({
  conversationId: "conversation",
  conversationType: "reintersect",
  liveById,
  anchorsFor: () => NO_ANCHORS,
  streaming: false,
  canWrite: true,
  isGenerating: false,
  latestTurnCompacted: false,
  reactionsEnabled: false,
  showAuthors: false,
  pendingClientTool: false,
  retryPending: false,
  onRegenerate: async () => undefined,
  onContinue: async () => undefined,
  onSaveEditedMessage: async () => undefined,
});

const event = (id: string) => ({ id }) as AgentEvent;

const turnEntry = (head: AgentEvent | undefined, segments: AgentEvent[] = []) =>
  ({
    kind: "turn",
    key: "message",
    messageId: "message",
    head,
    segments,
    eventIds: [...(head === undefined ? [] : [head.id]), ...segments.map(({ id }) => id)],
  }) satisfies TurnEntry<AgentEvent>;

describe("stableTurnView", () => {
  beforeEach(() => {
    buildView.mockClear();
  });

  it("reuses the view while the turn's events, live message and row context are unchanged", () => {
    const rowTurn = turnContext();
    const head = event("head");
    const first = stableTurnView({ entry: turnEntry(head), rowTurn, viewTurn: rowTurn });
    const second = stableTurnView({ entry: turnEntry(head), rowTurn, viewTurn: rowTurn });

    expect(second).toBe(first);
    expect(buildView).toHaveBeenCalledTimes(1);
  });

  it("rebuilds when a persisted event changes identity", () => {
    const rowTurn = turnContext();
    const head = event("head");
    const first = stableTurnView({
      entry: turnEntry(head, [event("segment")]),
      rowTurn,
      viewTurn: rowTurn,
    });

    expect(
      stableTurnView({ entry: turnEntry(head, [event("segment")]), rowTurn, viewTurn: rowTurn }),
    ).not.toBe(first);
  });

  it("rebuilds when the row context or the live message changes", () => {
    const rowTurn = turnContext();
    const head = event("head");
    const first = stableTurnView({ entry: turnEntry(head), rowTurn, viewTurn: rowTurn });
    const nextRowTurn = turnContext();
    const second = stableTurnView({
      entry: turnEntry(head),
      rowTurn: nextRowTurn,
      viewTurn: nextRowTurn,
    });
    const streaming = turnContext(new Map([["message", { id: "message" } as AgentUIMessage]]));
    const third = stableTurnView({
      entry: turnEntry(head),
      rowTurn: nextRowTurn,
      viewTurn: streaming,
    });

    expect(second).not.toBe(first);
    expect(third).not.toBe(second);
    expect(buildView).toHaveBeenCalledTimes(3);
  });

  it("never caches a turn that only exists in the live stream", () => {
    const rowTurn = turnContext();

    stableTurnView({ entry: turnEntry(undefined), rowTurn, viewTurn: rowTurn });
    stableTurnView({ entry: turnEntry(undefined), rowTurn, viewTurn: rowTurn });

    expect(buildView).toHaveBeenCalledTimes(2);
  });
});
