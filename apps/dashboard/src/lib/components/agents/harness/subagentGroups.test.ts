import type { AssetChainRow } from "$lib/components/agents/parts/assetReadGroups";
import type { CountedLabelParts } from "$lib/components/agents/parts/chainGroups";
import type { ViewChainPart } from "$lib/components/agents/parts/types";
import type { HarnessStep, HarnessSubagentStep } from "./types";
import { describe, expect, it } from "vitest";
import { groupSubagents, subagentGroupSummary, subagentPartPhase } from "./subagentGroups";

const step = (toolCallId: string, harnessStep: HarnessStep, state = "output-available") =>
  ({
    type: "harness-step",
    toolCallId,
    toolName: "Agent",
    state,
    step: harnessStep,
  }) as unknown as ViewChainPart;

const subagent = (toolCallId: string, state = "output-available") =>
  step(toolCallId, { kind: "subagent", description: toolCallId, background: false }, state);

const rows = (...parts: ReadonlyArray<ViewChainPart>): AssetChainRow[] =>
  parts.map((part, partIndex) => ({ kind: "part", part, partIndex }));

const shapeOf = (grouped: ReturnType<typeof groupSubagents>) =>
  grouped.map((row) =>
    row.kind === "subagents"
      ? `group:${row.parts.map(({ part }) => part.toolCallId).join(",")}`
      : row.kind,
  );

const text = ({ before, count, after }: CountedLabelParts) => `${before} ${count} ${after}`;

describe("groupSubagents", () => {
  it("leaves a lone subagent as its own step", () => {
    expect(shapeOf(groupSubagents(rows(subagent("a"))))).toStrictEqual(["part"]);
  });

  it("folds two or more consecutive subagents into one group", () => {
    const grouped = groupSubagents(rows(subagent("a"), subagent("b"), subagent("c")));

    expect(shapeOf(grouped)).toStrictEqual(["group:a,b,c"]);
    expect(grouped[0]?.partIndex).toBe(0);
  });

  it("splits groups at any other step", () => {
    const search = step("search", { kind: "webSearch", sources: [] });
    const reasoning = { type: "reasoning", state: "done", text: "Next." } as ViewChainPart;

    expect(
      shapeOf(
        groupSubagents(
          rows(subagent("a"), subagent("b"), search, subagent("c"), reasoning, subagent("d")),
        ),
      ),
    ).toStrictEqual(["group:a,b", "part", "part", "part", "part"]);
  });

  it("holds twelve subagents in one group", () => {
    const twelve = Array.from({ length: 12 }, (_, index) => subagent(`agent-${index}`));
    const [group] = groupSubagents(rows(...twelve));

    expect(group?.kind === "subagents" ? group.parts.length : 0).toBe(12);
  });

  it("returns a lone subagent row as it was given", () => {
    const [row] = rows(subagent("a"));

    expect(row && groupSubagents([row])[0]).toBe(row);
  });

  it("groups nothing in an empty chain", () => {
    expect(groupSubagents([])).toStrictEqual([]);
  });

  it("passes already grouped rows through untouched", () => {
    const reads = { kind: "reads", partIndex: 0, parts: [] } as unknown as AssetChainRow;

    expect(groupSubagents([reads])).toStrictEqual([reads]);
  });
});

describe("subagentGroupSummary", () => {
  it("counts the running subagents while any run", () => {
    expect(text(subagentGroupSummary(["running", "running", "running"]).label)).toBe(
      "Running 3 subagents…",
    );
    expect(text(subagentGroupSummary(["running", "completed", "running"]).label)).toBe(
      "Running 2 of 3 subagents…",
    );
    expect(subagentGroupSummary(["running", "completed"]).ongoing).toBe(true);
  });

  it("says still running once the turn is over but rows have not settled", () => {
    const summary = subagentGroupSummary(["stillRunning", "completed"]);

    expect(text(summary.label)).toBe("Still running 1 of 2 subagents.");
    expect(summary.ongoing).toBe(false);
  });

  it("counts every subagent once all have settled, noting the ones that did not finish", () => {
    const summary = subagentGroupSummary(["completed", "failed", "lost", "cancelled"]);

    expect(text(summary.label)).toBe("Ran 4 subagents.");
    expect(summary.unfinished).toBe(3);
    expect(subagentGroupSummary(["completed", "completed"]).unfinished).toBe(0);
  });

  it("says how many background subagents it started without claiming they ran", () => {
    expect(text(subagentGroupSummary(["started", "started"]).label)).toBe("Started 2 subagents.");
    expect(text(subagentGroupSummary(["started", "completed"]).label)).toBe(
      "Started 1 of 2 subagents.",
    );
    expect(subagentGroupSummary(["started", "started"]).ongoing).toBe(false);
    expect(text(subagentGroupSummary(["running", "started"]).label)).toBe(
      "Running 1 of 2 subagents…",
    );
  });
});

describe("subagentPartPhase", () => {
  const phaseOf = (state: string, harnessStep: HarnessSubagentStep) =>
    subagentPartPhase({
      part: {
        type: "harness-step",
        toolCallId: "a",
        toolName: "Agent",
        state: state as "input-available",
        step: harnessStep,
      },
      step: harnessStep,
    });

  it("reads a foreground step without a task row from its own state", () => {
    const foreground: HarnessSubagentStep = { kind: "subagent", background: false };

    expect(
      ["input-available", "output-available", "output-error", "output-denied"].map((state) =>
        phaseOf(state, foreground),
      ),
    ).toStrictEqual(["running", "completed", "failed", "cancelled"]);
  });

  it("reads a subagent stopped with its turn as cancelled", () => {
    const stopped = subagentPartPhase({
      part: {
        type: "harness-step",
        toolCallId: "a",
        toolName: "Agent",
        state: "output-error",
        stopped: true,
        step: { kind: "subagent", background: false },
      },
      step: { kind: "subagent", background: false },
    });

    expect(stopped).toBe("cancelled");
  });

  it("reads a launched background subagent without a task row as started, never ran", () => {
    expect(phaseOf("output-available", { kind: "subagent", background: true })).toBe("started");
    expect(
      phaseOf("output-available", { kind: "subagent", background: true, result: "Done." }),
    ).toBe("completed");
  });
});
