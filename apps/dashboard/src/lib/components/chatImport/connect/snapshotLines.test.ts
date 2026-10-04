import { describe, expect, it } from "vitest";
import { snapshotLines } from "./snapshotLines";

const START = {
  channelCount: 0,
  personCount: 0,
  proposalStatus: "idle",
  source: "oauth",
  activitySwept: false,
} as const;

const READ = { ...START, channelCount: 14, personCount: 6 } as const;

const statuses = (lines: ReturnType<typeof snapshotLines>) =>
  lines.map(({ key, status }) => [key, status]);

describe("snapshotLines", () => {
  it("reads channels and people while the activity check and circles wait", () => {
    const lines = snapshotLines(START);

    expect(statuses(lines)).toEqual([
      ["channels", "pending"],
      ["people", "pending"],
      ["activity", "todo"],
      ["circles", "todo"],
    ]);
    expect(lines[2]?.text).toBe("Check recent activity");
  });

  it("finishes channels before people", () => {
    const lines = snapshotLines({ ...START, channelCount: 14 });

    expect(statuses(lines)).toEqual([
      ["channels", "done"],
      ["people", "pending"],
      ["activity", "todo"],
      ["circles", "todo"],
    ]);
    expect(lines[0]?.text).toBe("14 channels");
  });

  it("counts people once they land", () => {
    const lines = snapshotLines({ ...START, channelCount: 14, personCount: 1 });

    expect(statuses(lines)).toEqual([
      ["channels", "done"],
      ["people", "done"],
      ["activity", "pending"],
      ["circles", "todo"],
    ]);
    expect(lines[1]?.text).toBe("1 person");
  });

  it("checks recent activity once channels and people are read", () => {
    expect(snapshotLines(READ)[2]).toEqual({
      key: "activity",
      status: "pending",
      text: "Checking recent activity…",
    });
    expect(snapshotLines({ ...START, personCount: 6 })[2]?.status).toBe("todo");
  });

  it("marks recent activity checked once the sweep lands", () => {
    const lines = snapshotLines({ ...READ, activitySwept: true });

    expect(lines[2]).toEqual({ key: "activity", status: "done", text: "Recent activity checked" });
    expect(lines[3]?.status).toBe("todo");
  });

  it.each(["queued", "running", "completed"] as const)(
    "treats recent activity as checked once the proposal is %s",
    (proposalStatus) => {
      expect(snapshotLines({ ...READ, proposalStatus })[2]?.status).toBe("done");
    },
  );

  it("leaves the activity check out of export imports", () => {
    expect(statuses(snapshotLines({ ...READ, source: "export" }))).toEqual([
      ["channels", "done"],
      ["people", "done"],
      ["circles", "todo"],
    ]);
    expect(
      statuses(snapshotLines({ ...READ, source: "export", proposalStatus: "running" })),
    ).toEqual([
      ["channels", "done"],
      ["people", "done"],
      ["circles", "pending"],
    ]);
  });

  it("groups channels into circles while the proposal runs", () => {
    const lines = snapshotLines({ ...READ, proposalStatus: "running" });

    expect(lines[3]).toEqual({
      key: "circles",
      status: "pending",
      text: "Grouping 14 channels into circles…",
    });
    expect(snapshotLines({ ...READ, proposalStatus: "queued" })[3]?.status).toBe("pending");
  });

  it("marks circles done once the proposal completes", () => {
    const lines = snapshotLines({ ...READ, proposalStatus: "completed" });

    expect(lines[3]).toEqual({ key: "circles", status: "done", text: "Circles ready to review" });
  });
});
