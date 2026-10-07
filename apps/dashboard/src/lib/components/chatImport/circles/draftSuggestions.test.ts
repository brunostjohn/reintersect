import type { CircleDraftChannel } from "./types";
import { provenBotFeed } from "@reintersect/zero/mutations";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { leftOutPeopleChannel, suggestionKind } from "./draftSuggestions";

const NOW = Date.UTC(2026, 9, 2);

const WINDOW = { nowMs: NOW, windowDays: 90 };

const evidence = (sampled: number | null, bots: number | null, humans: number | null) => ({
  sampledMessageCount: sampled,
  botMessageCount: bots,
  humanAuthorCount: humans,
});

const row = (overrides: Partial<CircleDraftChannel> = {}): CircleDraftChannel => ({
  id: "c1",
  sourceChannelId: "c1",
  sourceParentId: null,
  kind: "text",
  name: "deploys",
  categoryName: null,
  postCount: null,
  topic: "",
  purpose: "",
  memberSourceIds: [],
  groupId: "group-eng",
  skipReason: null,
  isPrivate: false,
  isGeneral: false,
  decision: "keep",
  proposedReason: null,
  needsReview: false,
  membersUnknown: false,
  ...evidence(null, null, null),
  botNames: [],
  activityCoveredSince: null,
  newestMessageAt: null,
  recentMessageCount: null,
  activeDaysInWindow: null,
  activityProbedAt: null,
  sharedWithTeamIds: [],
  ...overrides,
});

describe("provenBotFeed", () => {
  it("needs enough sampled messages, mostly bots and at most one human author", () => {
    expect(provenBotFeed(evidence(10, 9, 1))).toBe(true);
    expect(provenBotFeed(evidence(4, 4, 0))).toBe(false);
    expect(provenBotFeed(evidence(10, 7, 0))).toBe(false);
    expect(provenBotFeed(evidence(50, 49, 2))).toBe(false);
    expect(provenBotFeed(evidence(null, null, null))).toBe(false);
  });
});

describe("suggestionKind", () => {
  it("suggests proven inactive channels before feeds and never the general channel", () => {
    const covered = { recentMessageCount: 0, activityCoveredSince: Date.UTC(2026, 0, 1) };

    expect(suggestionKind(row(covered), WINDOW)).toEqual(Option.some("inactive"));
    expect(suggestionKind(row(evidence(20, 20, 0)), WINDOW)).toEqual(Option.some("feed"));
    expect(suggestionKind(row({ ...covered, isGeneral: true }), WINDOW)).toEqual(Option.none());
    expect(
      suggestionKind(row({ recentMessageCount: 0, activityCoveredSince: NOW }), WINDOW),
    ).toEqual(Option.none());
  });
});

describe("leftOutPeopleChannel", () => {
  const FEED = { kind: "skipped", reason: "botFeed" } as const;

  it("holds for a channel left out as a feed that people write in", () => {
    expect(leftOutPeopleChannel(row(evidence(40, 4, 6)), FEED)).toBe(true);
  });

  it("needs sampled messages that disprove the feed", () => {
    expect(leftOutPeopleChannel(row(evidence(40, 40, 0)), FEED)).toBe(false);
    expect(leftOutPeopleChannel(row(evidence(null, null, null)), FEED)).toBe(false);
  });

  it("ignores channels the proposal placed or left out for another reason", () => {
    expect(
      leftOutPeopleChannel(row(evidence(40, 4, 6)), { kind: "skipped", reason: "inactive" }),
    ).toBe(false);
    expect(
      leftOutPeopleChannel(row(evidence(40, 4, 6)), { kind: "circle", key: "group-eng" }),
    ).toBe(false);
  });
});
