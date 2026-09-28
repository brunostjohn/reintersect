import { describe, expect, it } from "vitest";
import { snapshotLines } from "./snapshotLines";

const START = { channelCount: 0, personCount: 0, proposalStatus: "idle" } as const;

const statuses = (lines: ReturnType<typeof snapshotLines>) =>
  lines.map(({ key, status }) => [key, status]);

describe("snapshotLines", () => {
  it("reads channels and people while circles wait", () => {
    expect(statuses(snapshotLines(START))).toEqual([
      ["channels", "pending"],
      ["people", "pending"],
      ["circles", "todo"],
    ]);
  });

  it("finishes channels before people", () => {
    const lines = snapshotLines({ ...START, channelCount: 14 });

    expect(statuses(lines)).toEqual([
      ["channels", "done"],
      ["people", "pending"],
      ["circles", "todo"],
    ]);
    expect(lines[0]?.text).toBe("14 channels");
  });

  it("counts people once they land", () => {
    const lines = snapshotLines({ ...START, channelCount: 14, personCount: 1 });

    expect(statuses(lines)).toEqual([
      ["channels", "done"],
      ["people", "done"],
      ["circles", "todo"],
    ]);
    expect(lines[1]?.text).toBe("1 person");
  });

  it("groups channels into circles while the proposal runs", () => {
    const lines = snapshotLines({ channelCount: 14, personCount: 6, proposalStatus: "running" });

    expect(lines[2]).toEqual({
      key: "circles",
      status: "pending",
      text: "Grouping 14 channels into circles…",
    });
    expect(
      snapshotLines({ channelCount: 14, personCount: 6, proposalStatus: "queued" })[2]?.status,
    ).toBe("pending");
  });

  it("marks circles done once the proposal completes", () => {
    const lines = snapshotLines({ channelCount: 14, personCount: 6, proposalStatus: "completed" });

    expect(lines[2]).toEqual({ key: "circles", status: "done", text: "Circles ready to review" });
  });
});
