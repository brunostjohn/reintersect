/// <reference types="jest" />

import { buildAgentListEntries, recencyGroupOf } from "./agentListEntries";

const at = (day: number, hour = 12, minute = 0) => new Date(2026, 9, day, hour, minute).getTime();

const NOW = at(11, 15);

describe("recencyGroupOf", () => {
  it("puts calendar days into today, yesterday, this week and earlier", () => {
    expect(recencyGroupOf(at(11, 0), NOW)).toBe("today");
    expect(recencyGroupOf(at(10, 23), NOW)).toBe("yesterday");
    expect(recencyGroupOf(at(5, 1), NOW)).toBe("thisWeek");
    expect(recencyGroupOf(at(4, 23), NOW)).toBe("earlier");
  });
});

describe("buildAgentListEntries", () => {
  it("opens each recency group with a label before its first conversation", () => {
    const entries = buildAgentListEntries(
      [
        { id: "a", lastMessageAt: at(11, 14) },
        { id: "b", lastMessageAt: at(11, 9) },
        { id: "c", lastMessageAt: at(10, 18, 30) },
        { id: "d", lastMessageAt: at(8) },
        { id: "e", lastMessageAt: at(6) },
        { id: "f", lastMessageAt: at(1) },
      ],
      NOW,
    );

    expect(entries.map((entry) => [entry.kind, entry.key])).toEqual([
      ["group", "group:today"],
      ["row", "a"],
      ["row", "b"],
      ["group", "group:yesterday"],
      ["row", "c"],
      ["group", "group:thisWeek"],
      ["row", "d"],
      ["row", "e"],
      ["group", "group:earlier"],
      ["row", "f"],
    ]);
  });

  it("marks only the label at the top of the list as first", () => {
    const entries = buildAgentListEntries(
      [
        { id: "a", lastMessageAt: at(10) },
        { id: "b", lastMessageAt: at(2) },
      ],
      NOW,
    );

    expect(entries.flatMap((entry) => (entry.kind === "group" ? [entry] : []))).toEqual([
      { kind: "group", key: "group:yesterday", group: "yesterday", first: true },
      { kind: "group", key: "group:earlier", group: "earlier", first: false },
    ]);
  });

  it("returns nothing for an empty list", () => {
    expect(buildAgentListEntries([], NOW)).toEqual([]);
  });
});
