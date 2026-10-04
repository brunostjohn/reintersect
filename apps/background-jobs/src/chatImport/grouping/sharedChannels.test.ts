import type {
  GroupingChannel,
  GroupingResult,
  GroupingStats,
} from "@reintersect/chat-import/grouping";
import type { NormalizedProposalGroup } from "@reintersect/chat-import/proposal";
import { describe, expect, it } from "@effect/vitest";
import { buildFeatures } from "@reintersect/chat-import/grouping";
import { Array } from "effect";
import { isolateSharedChannels, sharedCandidates } from "#chatImport/grouping/sharedChannels";

const NOW = Date.UTC(2026, 9, 1);

const channel = (
  sourceChannelId: string,
  name: string,
  fields: Partial<GroupingChannel> = {},
): GroupingChannel => ({
  sourceChannelId,
  name,
  topic: "",
  purpose: "",
  memberCount: 2,
  activeDaysInWindow: 4,
  recentMessageCount: null,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  activityCoveredSinceMs: null,
  membersUnknown: false,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  memberSourceIds: ["U1", "U2"],
  sourceCreatedAtMs: null,
  kind: "text",
  categoryName: null,
  newestMessageAtMs: NOW,
  ...fields,
});

const GENERAL = channel("C-general", "general", { isGeneral: true });

const featuresOf = (channels: ReadonlyArray<GroupingChannel>) =>
  buildFeatures({
    providerLabel: "Slack",
    channels,
    people: Array.map(["U1", "U2", "U3"], (sourceUserId) => ({
      sourceUserId,
      isBot: false,
      isDeleted: false,
    })),
    nowMs: NOW,
    windowDays: 30,
  }).features;

const STATS: GroupingStats = {
  circles: 0,
  escalated: 0,
  inactive: 0,
  botFeeds: 0,
  flagged: 0,
  mergedForCap: 0,
  folded: 0,
  skipped: 0,
  probeQueued: 0,
};

const proposal = (fields: Partial<GroupingResult>): GroupingResult => ({
  groups: [],
  folds: [],
  skipped: [],
  probeChannelIds: [],
  reviewChannelIds: [],
  stats: STATS,
  ...fields,
});

const circle = (
  name: string,
  channelIds: Array.NonEmptyReadonlyArray<string>,
): NormalizedProposalGroup => ({
  name,
  emoji: "🙂",
  channelIds,
  reason: `Work around ${name}`,
  isGeneral: false,
});

const generalCircle = (channelIds: Array.NonEmptyReadonlyArray<string>) => ({
  ...circle("General", channelIds),
  isGeneral: true,
});

const ownCircle = (sourceChannelId: string, name: string) => ({
  name,
  emoji: "💬",
  channelIds: [sourceChannelId],
  reason: `Built around #${name}`,
  isGeneral: false,
});

interface IsolateOptions {
  readonly channels: ReadonlyArray<GroupingChannel>;
  readonly sharedChannelIds: ReadonlyArray<string>;
  readonly result: GroupingResult;
}

const isolate = ({ channels, sharedChannelIds, result }: IsolateOptions) => {
  const features = featuresOf(channels);

  return isolateSharedChannels({
    result,
    features,
    shared: sharedCandidates({ features, sharedChannelIds }),
  });
};

describe("sharedCandidates", () => {
  it("leaves out Slack's general channel, archived channels and proven inactive ones", () => {
    const features = featuresOf([
      GENERAL,
      channel("C-archived", "ext-old", { isArchived: true }),
      channel("C-quiet", "ext-quiet", { activeDaysInWindow: 0 }),
      channel("C-partner", "ext-partner"),
      channel("C-internal", "eng"),
    ]);

    expect(
      Array.map(
        sharedCandidates({
          features,
          sharedChannelIds: ["C-general", "C-archived", "C-quiet", "C-partner"],
        }),
        ({ channel: { sourceChannelId } }) => sourceChannelId,
      ),
    ).toEqual(["C-partner"]);
  });
});

describe("isolateSharedChannels", () => {
  it("returns the proposal untouched when no shared channel needs moving", () => {
    const result = proposal({
      groups: [generalCircle(["C-general"]), circle("Team eng", ["C-eng-1", "C-eng-2"])],
    });

    expect(
      isolate({
        channels: [GENERAL, channel("C-eng-1", "eng-api"), channel("C-eng-2", "eng-web")],
        sharedChannelIds: [],
        result,
      }),
    ).toBe(result);
  });

  it("lifts a shared channel out of a circle into its own circle named after the channel", () => {
    const isolated = isolate({
      channels: [
        GENERAL,
        channel("C-eng-1", "eng-api"),
        channel("C-eng-2", "eng-web"),
        channel("C-partner", "ext-acme-launch"),
      ],
      sharedChannelIds: ["C-partner"],
      result: proposal({
        groups: [
          generalCircle(["C-general"]),
          circle("Team eng", ["C-eng-1", "C-partner", "C-eng-2"]),
        ],
        reviewChannelIds: ["C-eng-2", "C-partner"],
        stats: { ...STATS, circles: 1, flagged: 2 },
      }),
    });

    expect(isolated.groups).toEqual([
      generalCircle(["C-general"]),
      circle("Team eng", ["C-eng-1", "C-eng-2"]),
      ownCircle("C-partner", "ext-acme-launch"),
    ]);
    expect(isolated.reviewChannelIds).toEqual(["C-eng-2"]);
    expect(isolated.stats).toMatchObject({ circles: 2, flagged: 1 });
  });

  it("keeps a shared channel already alone and moves folds that pointed at it to General", () => {
    const isolated = isolate({
      channels: [GENERAL, channel("C-incident", "incident-db"), channel("C-partner", "ext-acme")],
      sharedChannelIds: ["C-partner"],
      result: proposal({
        groups: [generalCircle(["C-general"]), circle("Acme launch", ["C-partner"])],
        folds: [{ channelId: "C-incident", groupIndex: 1, reason: "Short-lived incident channel" }],
      }),
    });

    expect(isolated.groups).toEqual([
      generalCircle(["C-general"]),
      circle("Acme launch", ["C-partner"]),
    ]);
    expect(isolated.folds).toEqual([
      { channelId: "C-incident", groupIndex: 0, reason: "Short-lived incident channel" },
    ]);
  });

  it("unfolds a shared channel and pulls another out of General", () => {
    const isolated = isolate({
      channels: [
        GENERAL,
        channel("C-partner-a", "ext-acme"),
        channel("C-partner-b", "ext-globex-launch"),
      ],
      sharedChannelIds: ["C-partner-a", "C-partner-b"],
      result: proposal({
        groups: [generalCircle(["C-general", "C-partner-a"])],
        folds: [{ channelId: "C-partner-b", groupIndex: 0, reason: "Short-lived launch channel" }],
        stats: { ...STATS, folded: 1 },
      }),
    });

    expect(isolated.groups).toEqual([
      generalCircle(["C-general"]),
      ownCircle("C-partner-a", "ext-acme"),
      ownCircle("C-partner-b", "ext-globex-launch"),
    ]);
    expect(isolated.folds).toEqual([]);
    expect(isolated.stats).toMatchObject({ circles: 2, folded: 0 });
  });

  it("brings back a shared channel skipped on a guess and keeps the proven skips", () => {
    const isolated = isolate({
      channels: [
        GENERAL,
        channel("C-archived", "ext-old", { isArchived: true }),
        channel("C-bots", "ext-alerts", {
          sampledMessageCount: 20,
          botMessageCount: 20,
          humanAuthorCount: 0,
        }),
        channel("C-guess", "ext-partner", { memberSourceIds: ["UEXTERNAL"] }),
        channel("C-mostly-bots", "ext-deploys", {
          sampledMessageCount: 20,
          botMessageCount: 19,
          humanAuthorCount: 1,
        }),
        channel("C-quiet", "ext-quiet", { activeDaysInWindow: 0 }),
      ],
      sharedChannelIds: ["C-archived", "C-bots", "C-guess", "C-mostly-bots", "C-quiet"],
      result: proposal({
        groups: [generalCircle(["C-general"])],
        skipped: [
          { channelId: "C-archived", reason: "archived" },
          { channelId: "C-bots", reason: "botFeed" },
          { channelId: "C-guess", reason: "empty" },
          { channelId: "C-mostly-bots", reason: "botFeed" },
          { channelId: "C-quiet", reason: "inactive" },
        ],
        stats: { ...STATS, skipped: 5, botFeeds: 2, inactive: 1 },
      }),
    });

    expect(isolated.groups).toEqual([
      generalCircle(["C-general"]),
      ownCircle("C-guess", "ext-partner"),
      ownCircle("C-mostly-bots", "ext-deploys"),
    ]);
    expect(isolated.skipped).toEqual([
      { channelId: "C-archived", reason: "archived" },
      { channelId: "C-bots", reason: "botFeed" },
      { channelId: "C-quiet", reason: "inactive" },
    ]);
    expect(isolated.stats).toMatchObject({ circles: 2, skipped: 3, botFeeds: 1, inactive: 1 });
  });

  it("gives a fold its own circle when no General or unshared circle is left to hold it", () => {
    const isolated = isolate({
      channels: [channel("C-incident", "incident-db"), channel("C-partner", "ext-acme")],
      sharedChannelIds: ["C-partner"],
      result: proposal({
        groups: [circle("Acme launch", ["C-partner"])],
        folds: [{ channelId: "C-incident", groupIndex: 0, reason: "Short-lived incident channel" }],
      }),
    });

    expect(isolated.groups).toEqual([
      circle("Acme launch", ["C-partner"]),
      ownCircle("C-incident", "incident-db"),
    ]);
    expect(isolated.folds).toEqual([]);
    expect(isolated.reviewChannelIds).toEqual(["C-incident"]);
  });
});
