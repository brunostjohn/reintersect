import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { circleStats, namePrefix, placedEvidence, skippedEvidence } from "./channelEvidence";

const CIRCLE = [
  { name: "platform-api", memberSourceIds: ["U1", "U2", "U3"] },
  { name: "platform-web", memberSourceIds: ["U2", "U3"] },
  { name: "infra", memberSourceIds: ["U9"] },
];

const SKIPPED = {
  botNames: ["GitHub"],
  newestMessageAt: null,
  activityCoveredSince: null,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
};

describe("namePrefix", () => {
  it("reads the lowercase token before the first separator", () => {
    expect(namePrefix("Platform-API")).toEqual(Option.some("platform"));
    expect(namePrefix("team_design")).toEqual(Option.some("team"));
    expect(namePrefix("general")).toEqual(Option.none());
    expect(namePrefix("a-b")).toEqual(Option.none());
  });
});

describe("circleStats", () => {
  it("counts the channels each member and name prefix appears in", () => {
    const { memberCounts, prefixCounts } = circleStats(CIRCLE);

    expect([...memberCounts]).toEqual([
      ["U1", 1],
      ["U2", 2],
      ["U3", 2],
      ["U9", 1],
    ]);
    expect([...prefixCounts]).toEqual([["platform", 2]]);
  });
});

describe("placedEvidence", () => {
  const stats = circleStats(CIRCLE);

  it("leads with shared people when most members are shared", () => {
    expect(
      placedEvidence({
        channel: { name: "platform-web", memberSourceIds: ["U2", "U3"] },
        circleKey: "group-platform",
        stats,
        counted: true,
      }),
    ).toEqual({ kind: "sharedPeople", shared: 2, total: 2, circleKey: "group-platform" });
    expect(
      placedEvidence({
        channel: { name: "platform-api", memberSourceIds: ["U1", "U2", "U3"] },
        circleKey: "group-platform",
        stats,
        counted: true,
      }),
    ).toEqual({ kind: "sharedPeople", shared: 2, total: 3, circleKey: "group-platform" });
  });

  it("prefers a matching name prefix over a minority overlap", () => {
    expect(
      placedEvidence({
        channel: { name: "platform-ops", memberSourceIds: ["U1", "U7", "U8"] },
        circleKey: "group-platform",
        stats,
        counted: false,
      }),
    ).toEqual({ kind: "namePrefix", prefix: "platform" });
  });

  it("falls back to a weak overlap, then to no evidence", () => {
    expect(
      placedEvidence({
        channel: { name: "ops", memberSourceIds: ["U1", "U7", "U8"] },
        circleKey: "group-platform",
        stats,
        counted: false,
      }),
    ).toEqual({ kind: "sharedPeople", shared: 1, total: 3, circleKey: "group-platform" });
    expect(
      placedEvidence({
        channel: { name: "infra", memberSourceIds: ["U9"] },
        circleKey: "group-platform",
        stats,
        counted: true,
      }),
    ).toEqual({ kind: "none" });
  });
});

describe("skippedEvidence", () => {
  const windowStartMs = Date.UTC(2026, 6, 4);

  it("names the posting apps of a feed", () => {
    expect(skippedEvidence({ channel: SKIPPED, reason: "botFeed", windowStartMs })).toEqual({
      kind: "apps",
      names: ["GitHub"],
    });
  });

  it("says people write in a feed the sampled messages disprove", () => {
    const written = { sampledMessageCount: 40, botMessageCount: 4, humanAuthorCount: 6 };
    const automated = { sampledMessageCount: 40, botMessageCount: 40, humanAuthorCount: 0 };

    expect(
      skippedEvidence({ channel: { ...SKIPPED, ...written }, reason: "botFeed", windowStartMs }),
    ).toEqual({ kind: "people" });
    expect(
      skippedEvidence({ channel: { ...SKIPPED, ...automated }, reason: "botFeed", windowStartMs }),
    ).toEqual({ kind: "apps", names: ["GitHub"] });
    expect(
      skippedEvidence({ channel: { ...SKIPPED, ...written }, reason: "archived", windowStartMs }),
    ).toEqual({ kind: "archived" });
  });

  it("dates the last message of an inactive channel or the evidence window", () => {
    const at = Date.UTC(2026, 2, 14);
    const since = Date.UTC(2026, 5, 1);

    expect(
      skippedEvidence({
        channel: { ...SKIPPED, newestMessageAt: at },
        reason: "inactive",
        windowStartMs,
      }),
    ).toEqual({ kind: "lastMessage", at });
    expect(
      skippedEvidence({
        channel: { ...SKIPPED, activityCoveredSince: since },
        reason: "inactive",
        windowStartMs,
      }),
    ).toEqual({ kind: "noMessagesSince", since });
    expect(skippedEvidence({ channel: SKIPPED, reason: "inactive", windowStartMs })).toEqual({
      kind: "noMessagesSince",
      since: windowStartMs,
    });
  });

  it("reports archived, empty and the reviewer's own choice as they are", () => {
    expect(skippedEvidence({ channel: SKIPPED, reason: "archived", windowStartMs })).toEqual({
      kind: "archived",
    });
    expect(skippedEvidence({ channel: SKIPPED, reason: "empty", windowStartMs })).toEqual({
      kind: "empty",
    });
    expect(skippedEvidence({ channel: SKIPPED, reason: "user", windowStartMs })).toEqual({
      kind: "user",
    });
  });
});
