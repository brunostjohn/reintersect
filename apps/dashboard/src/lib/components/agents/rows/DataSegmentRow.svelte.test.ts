import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DataSegmentRow from "./DataSegmentRow.svelte";
import { storyCore, storySegmentRow, storyTurn } from "./segmentRowStoryFixtures";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const failed: AgentErrorData = {
  kind: "provider-overloaded",
  phase: "failed",
  provider: "AnthropicClaudeCode",
  title: "Anthropic is overloaded",
  retryable: true,
};

const errorRow = storySegmentRow({
  kind: "error",
  anchor: 12,
  part: { type: "data-agentError", data: failed },
});

afterEach(() => cleanup());

describe("DataSegmentRow errors", () => {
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
