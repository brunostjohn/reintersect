/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { countedText, groupRuns, subagentGroupSummary } from "./subagentGroups";

describe("subagent groups", () => {
  it("groups consecutive members only", () => {
    expect(groupRuns([1, 2, 3, 5, 7, 8], (value) => value % 2 === 1)).toEqual([
      [1],
      [2],
      [3, 5, 7],
      [8],
    ]);
  });

  it("counts running, started and finished subagents like the web", () => {
    expect(countedText(subagentGroupSummary(["running", "completed"]).label)).toBe(
      "Running 1 of 2 subagents…",
    );
    expect(countedText(subagentGroupSummary(["started", "started"]).label)).toBe(
      "Started 2 subagents.",
    );
    expect(subagentGroupSummary(["completed", "failed", "cancelled"])).toMatchObject({
      ongoing: false,
      unfinished: 2,
    });
    expect(countedText(subagentGroupSummary(["completed", "completed"]).label)).toBe(
      "Ran 2 subagents.",
    );
  });
});
