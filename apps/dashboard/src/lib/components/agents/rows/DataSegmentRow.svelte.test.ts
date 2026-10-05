import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import type { ConversationCore } from "$lib/components/agents/conversation";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DataSegmentRow from "./DataSegmentRow.svelte";
import { STORY_MESSAGE_ID, storyCore, storySegmentRow, storyTurn } from "./segmentRowStoryFixtures";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const failed: AgentErrorData = {
  kind: "provider-overloaded",
  phase: "failed",
  provider: "AnthropicClaudeCode",
  title: "Anthropic is overloaded",
  retryable: true,
};

const lostSession: AgentErrorData = {
  kind: "session-unrecoverable",
  phase: "failed",
  provider: "AnthropicClaudeCode",
  title: "Couldn't restore Claude Code's session",
  retryable: false,
};

const errorRowFor = (data: AgentErrorData) =>
  storySegmentRow({ kind: "error", anchor: 12, part: { type: "data-agentError", data } });

const errorRow = errorRowFor(failed);

interface HarnessCoreOptions {
  canWrite?: boolean;
  lastAssistantMessageId?: string;
}

const harnessCore = ({
  canWrite = true,
  lastAssistantMessageId = STORY_MESSAGE_ID,
}: HarnessCoreOptions = {}) =>
  ({
    ...storyCore,
    turns: { ...storyCore.turns, lastAssistantMessageId },
    capabilities: AGENT_CAPABILITIES.claudeCode,
    canWrite,
    turnRewrite: { retryReply: vi.fn(() => Promise.resolve()) },
  }) as unknown as ConversationCore;

afterEach(() => cleanup());

describe("DataSegmentRow errors", () => {
  it("keeps incomplete error data harmless until the title and phase arrive", () => {
    const view = render(DataSegmentRow, {
      core: storyCore,
      turn: storyTurn(),
      row: storySegmentRow({
        kind: "error",
        anchor: 12,
        part: { type: "data-agentError", data: {} },
      }),
    });

    expect(screen.queryByRole("alert")).toBeNull();
    expect(view.container.textContent).toBe("");
  });

  it("holds a failure back as a thin row while the turn is still active", () => {
    const view = render(DataSegmentRow, {
      core: storyCore,
      turn: storyTurn({ turnActive: true, settled: false }),
      row: errorRow,
    });

    expect(screen.queryByRole("alert")).toBeNull();
    expect(view.container.firstElementChild?.childElementCount).toBe(0);
    expect(view.container.firstElementChild?.classList.contains("min-h-2")).toBe(true);
  });

  it("shows the failure once the turn settles", () => {
    const view = render(DataSegmentRow, { core: storyCore, turn: storyTurn(), row: errorRow });

    expect(screen.getByRole("alert").textContent).toContain("Anthropic is overloaded");
    expect(view.container.firstElementChild?.childElementCount).toBe(1);
  });

  it("keeps a thin row for a part it cannot read", () => {
    const view = render(DataSegmentRow, {
      core: storyCore,
      turn: storyTurn(),
      row: storySegmentRow({ kind: "update", anchor: 12, part: { type: "text", text: "" } }),
    });

    expect(view.container.firstElementChild?.childElementCount).toBe(0);
    expect(view.container.firstElementChild?.classList.contains("min-h-2")).toBe(true);
  });
});

describe("DataSegmentRow error actions", () => {
  it("keeps Try again for an agent that cannot regenerate", async () => {
    const core = harnessCore();
    const declined = { ...failed, kind: "provider-declined" } satisfies AgentErrorData;

    render(DataSegmentRow, { core, turn: storyTurn(), row: errorRowFor(declined) });
    await fireEvent.click(screen.getByRole("button", { name: /Try again/ }));

    expect(core.turnRewrite.retryReply).toHaveBeenCalledExactlyOnceWith(
      STORY_MESSAGE_ID,
      expect.objectContaining({ kind: "provider-declined" }),
    );
  });

  it("offers no retry on an error card that is not the last reply", () => {
    render(DataSegmentRow, {
      core: harnessCore({ lastAssistantMessageId: "assistant-newer" }),
      turn: storyTurn(),
      row: errorRow,
    });

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });

  it("offers a fresh session when the earlier session could not be restored", async () => {
    const core = harnessCore();

    render(DataSegmentRow, { core, turn: storyTurn(), row: errorRowFor(lostSession) });

    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Start fresh session" }));
    expect(core.turnRewrite.retryReply).toHaveBeenCalledExactlyOnceWith(
      STORY_MESSAGE_ID,
      expect.objectContaining({ kind: "session-unrecoverable" }),
    );
  });

  it("hides the fresh session action from a viewer who can't write", () => {
    render(DataSegmentRow, {
      core: harnessCore({ canWrite: false }),
      turn: storyTurn(),
      row: errorRowFor(lostSession),
    });

    expect(screen.getByRole("alert").textContent).toContain("Couldn't restore");
    expect(screen.queryByRole("button", { name: "Start fresh session" })).toBeNull();
  });
});
