import { describe, expect, it } from "vitest";
import { hasOpenStoryRun, latestStoryRun, storyRunState } from "./storyRuns";

interface RunOptions {
  readonly id: string;
  readonly state: Parameters<typeof storyRunState>[0];
  readonly promptBlockId?: string;
}

const run = ({ id, state, promptBlockId = "block-a" }: RunOptions) => ({
  id,
  state,
  promptBlockId,
});

describe("hasOpenStoryRun", () => {
  it("holds a second ask on a prompt while its run is queued, gathering or streaming", () => {
    expect(hasOpenStoryRun([run({ id: "r1", state: "queued" })], "block-a")).toBe(true);
    expect(hasOpenStoryRun([run({ id: "r1", state: "gathering" })], "block-a")).toBe(true);
    expect(hasOpenStoryRun([run({ id: "r1", state: "streaming" })], "block-a")).toBe(true);
  });

  it("lets the asker ask again once the run has finished", () => {
    expect(hasOpenStoryRun([run({ id: "r1", state: "applied" })], "block-a")).toBe(false);
    expect(hasOpenStoryRun([run({ id: "r1", state: "failed" })], "block-a")).toBe(false);
    expect(hasOpenStoryRun([run({ id: "r1", state: "undone" })], "block-a")).toBe(false);
  });

  it("only looks at runs for the prompt being asked", () => {
    expect(
      hasOpenStoryRun([run({ id: "r1", state: "streaming", promptBlockId: "block-b" })], "block-a"),
    ).toBe(false);
    expect(hasOpenStoryRun([], "block-a")).toBe(false);
  });
});

describe("latestStoryRun", () => {
  it("reports the newest run for a prompt in the editor's run vocabulary", () => {
    const runs = [
      run({ id: "r1", state: "failed" }),
      run({ id: "r2", state: "streaming" }),
      run({ id: "r3", state: "queued", promptBlockId: "block-b" }),
    ];

    expect(latestStoryRun(runs, "block-a")).toEqual({ runId: "r2", state: "writing" });
    expect(latestStoryRun(runs, "block-b")).toEqual({ runId: "r3", state: "queued" });
  });

  it("has nothing for a prompt with no runs or no block id", () => {
    expect(latestStoryRun([run({ id: "r1", state: "applied" })], "block-z")).toBeUndefined();
    expect(latestStoryRun([run({ id: "r1", state: "applied" })], null)).toBeUndefined();
  });

  it("shows an empty answer as a failure the asker can retry", () => {
    expect(storyRunState("empty")).toBe("failed");
    expect(storyRunState("undoConflict")).toBe("applied");
  });
});
