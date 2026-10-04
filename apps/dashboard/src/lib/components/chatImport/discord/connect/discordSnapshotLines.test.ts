import { describe, expect, it } from "vitest";
import { discordSnapshotLines } from "./discordSnapshotLines";

const START = { channelCount: 0, forumCount: 0, personCount: 0, proposalStatus: "idle" } as const;

const statuses = (lines: ReturnType<typeof discordSnapshotLines>) =>
  lines.map(({ key, status }) => [key, status]);

describe("discordSnapshotLines", () => {
  it("reads channels and people while circles wait", () => {
    expect(statuses(discordSnapshotLines(START))).toEqual([
      ["channels", "pending"],
      ["people", "pending"],
      ["circles", "todo"],
    ]);
  });

  it("names forums next to channels once the server is read", () => {
    const [channels] = discordSnapshotLines({ ...START, channelCount: 10, forumCount: 3 });

    expect(channels).toMatchObject({ status: "done", text: "10 channels and 3 forums" });
  });

  it("leaves forums out when the server has none", () => {
    const [channels] = discordSnapshotLines({ ...START, channelCount: 1 });

    expect(channels?.text).toBe("1 channel");
  });

  it("counts people, then groups every channel and forum", () => {
    const lines = discordSnapshotLines({
      channelCount: 10,
      forumCount: 3,
      personCount: 214,
      proposalStatus: "running",
    });

    expect(statuses(lines)).toEqual([
      ["channels", "done"],
      ["people", "done"],
      ["circles", "pending"],
    ]);
    expect(lines[1]?.text).toBe("214 people");
    expect(lines[2]?.text).toBe("Grouping 13 channels into circles…");
  });

  it("finishes when the circles are ready", () => {
    const lines = discordSnapshotLines({
      channelCount: 10,
      forumCount: 3,
      personCount: 214,
      proposalStatus: "completed",
    });

    expect(lines[2]).toMatchObject({ status: "done", text: "Circles ready to review" });
  });
});
