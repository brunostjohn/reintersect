import type { GroupingChannel, GroupingInput } from "@reintersect/chat-import/grouping";
import type {
  GeneratedWorkspace,
  GoldChannel,
  RevealOptions,
  WorkspaceChannelCount,
} from "#evals/slack/workspace/types";
import { describe, expect, it } from "@effect/vitest";
import { BOT_FEED_MIN_BOT_SHARE, looksLikeFeed } from "@reintersect/chat-import/grouping";
import { Array, Duration, Effect, HashSet, Option, Record } from "effect";
import { DAY_MS } from "#evals/slack/workspace/activity";
import {
  DEFAULT_PROBE_BUDGET,
  DEFAULT_SWEEP_PAGES,
  HIDDEN_EVIDENCE,
  PROBE_SAMPLE_SIZE,
  SWEEP_PAGE_SIZE,
  sampledAuthorship,
  scaledSweepBudget,
} from "#evals/slack/workspace/evidence";
import { generateWorkspace } from "#evals/slack/workspace/generator";
import { revealProbe } from "#evals/slack/workspace/reveal";
import { revealSample } from "#evals/slack/workspace/sweep";

const SAMPLE: RevealOptions = {
  mode: "sample",
  sweepPages: DEFAULT_SWEEP_PAGES,
  probeBudget: DEFAULT_PROBE_BUDGET,
};

const goldOf = (workspace: GeneratedWorkspace, id: string) =>
  Option.getOrThrow(Record.get(workspace.gold, id));

const windowStartOf = (input: GroupingInput) => input.nowMs - input.windowDays * DAY_MS;

const provesInactive = (channel: GroupingChannel, windowStartMs: number) =>
  channel.recentMessageCount === 0 &&
  channel.activityCoveredSinceMs !== null &&
  channel.activityCoveredSinceMs <= windowStartMs;

const impactOf = (workspace: GeneratedWorkspace, channel: GroupingChannel) => {
  const bots = HashSet.fromIterable(
    Array.filterMap(workspace.input.people, (person) =>
      Option.liftPredicate(person.sourceUserId, () => person.isBot),
    ),
  );

  return channel.memberSourceIds.length === 0
    ? (channel.memberCount ?? 0)
    : Array.filter(channel.memberSourceIds, (id) => !HashSet.has(bots, id)).length;
};

const gold = (overrides: Partial<GoldChannel["activity"]>): GoldChannel => ({
  kind: "team",
  circle: "team:a",
  disposition: "circle",
  skipReason: null,
  important: false,
  activity: {
    newestMessageAtMs: null,
    oldestInWindowAtMs: null,
    activeDaysInWindow: 10,
    recentMessageCount: 100,
    ...overrides,
  },
  authorship: { botMessageCount: 0, humanAuthorCount: 4, botNames: [] },
});

const NOW_MS = Date.UTC(2026, 8, 30);

const handBuiltChannel = (
  sourceChannelId: string,
  memberSourceIds: ReadonlyArray<string>,
): GroupingChannel => ({
  sourceChannelId,
  name: sourceChannelId.toLowerCase(),
  topic: "",
  purpose: "",
  memberCount: memberSourceIds.length,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  memberSourceIds,
  membersUnknown: false,
  sourceCreatedAtMs: null,
  kind: "text",
  categoryName: null,
  ...HIDDEN_EVIDENCE,
});

const HAND_BUILT_INPUT: GroupingInput = {
  providerLabel: "Slack",
  channels: [handBuiltChannel("CNEW", ["U1"]), handBuiltChannel("COLD", ["U1", "U2"])],
  people: [
    { sourceUserId: "U1", isBot: false, isDeleted: false },
    { sourceUserId: "U2", isBot: false, isDeleted: false },
  ],
  nowMs: NOW_MS,
  windowDays: 90,
};

const HAND_BUILT_GOLD = {
  CNEW: gold({ newestMessageAtMs: NOW_MS, oldestInWindowAtMs: NOW_MS - 10 * DAY_MS }),
  COLD: gold({
    newestMessageAtMs: NOW_MS - 10 * DAY_MS,
    oldestInWindowAtMs: NOW_MS - 20 * DAY_MS,
  }),
};

describe("reveal modes", () => {
  it("hides every activity and authorship signal without search", () => {
    const workspace = generateWorkspace({ seed: 21, channelCount: 120 });

    expect(workspace.sweep).toBeNull();
    Array.forEach(workspace.input.channels, (channel) => {
      expect({ ...channel, ...HIDDEN_EVIDENCE }).toEqual(channel);
    });
  });

  it("reveals the full window and authorship from an export", () => {
    const workspace = generateWorkspace({
      seed: 21,
      channelCount: 120,
      reveal: { ...SAMPLE, mode: "export" },
    });
    const windowStartMs = windowStartOf(workspace.input);

    Array.forEach(workspace.input.channels, (channel) => {
      const { activity, authorship } = goldOf(workspace, channel.sourceChannelId);

      expect(channel).toMatchObject({
        activeDaysInWindow: activity.activeDaysInWindow,
        newestMessageAtMs: activity.newestMessageAtMs,
        recentMessageCount: activity.recentMessageCount,
        sampledMessageCount: activity.recentMessageCount,
        botMessageCount: authorship.botMessageCount,
        humanAuthorCount: authorship.humanAuthorCount,
        botNames: authorship.botNames,
        activityCoveredSinceMs: windowStartMs,
      });
    });
  });

  it("reveals full-window probe evidence only for the probed channels", () => {
    const workspace = generateWorkspace({ seed: 21, channelCount: 120 });
    const probedIds = Array.map(Array.take(workspace.input.channels, 10), (c) => c.sourceChannelId);
    const probed = revealProbe(workspace, probedIds);
    const windowStartMs = windowStartOf(workspace.input);

    Array.forEach(probed.input.channels, (channel) => {
      const { activity } = goldOf(workspace, channel.sourceChannelId);
      const wasProbed = probedIds.includes(channel.sourceChannelId);

      expect(channel.recentMessageCount).toBe(wasProbed ? activity.recentMessageCount : null);
      expect(channel.sampledMessageCount).toBe(
        wasProbed ? Math.min(PROBE_SAMPLE_SIZE, activity.recentMessageCount) : null,
      );
      expect(channel.activityCoveredSinceMs).toBe(wasProbed ? windowStartMs : null);
      expect(channel.activeDaysInWindow).toBeNull();
    });
    expect(probed.gold).toBe(workspace.gold);
  });
});

describe("sample reveal", () => {
  it("covers newest first up to the page budget and probes unseen feed-like channels first, then by impact", () => {
    const workspace = generateWorkspace({ seed: 7, channelCount: 905, reveal: SAMPLE });
    const sweep = Option.getOrThrow(Option.fromNullable(workspace.sweep));
    const windowStartMs = windowStartOf(workspace.input);
    const probed = Array.filter(
      workspace.input.channels,
      (channel) => channel.activityCoveredSinceMs === windowStartMs,
    );
    const swept = Array.filter(
      workspace.input.channels,
      (channel) => channel.activityCoveredSinceMs === sweep.coveredSinceMs,
    );
    const sweptMessages = Array.reduce(swept, 0, (sum, c) => sum + (c.sampledMessageCount ?? 0));
    const budget = DEFAULT_SWEEP_PAGES * SWEEP_PAGE_SIZE;

    expect(sweep).toMatchObject({ pages: DEFAULT_SWEEP_PAGES, exhausted: false });
    expect(sweep.coveredSinceMs).toBeGreaterThan(windowStartMs);
    expect(sweep.coveredDays).toBeCloseTo((workspace.input.nowMs - sweep.coveredSinceMs) / DAY_MS);
    expect(probed).toHaveLength(DEFAULT_PROBE_BUDGET);
    expect(sweep.probed).toBe(DEFAULT_PROBE_BUDGET);
    expect(swept.length + probed.length).toBe(workspace.input.channels.length);
    const probedMessages = Array.reduce(
      probed,
      0,
      (sum, c) => sum + goldOf(workspace, c.sourceChannelId).activity.recentMessageCount,
    );

    expect(sweptMessages + probedMessages).toBeGreaterThan(budget * 0.95);
    expect(sweptMessages).toBeLessThanOrEqual(budget + sweep.reached);

    Array.forEach(swept, (channel) => {
      const { activity } = goldOf(workspace, channel.sourceChannelId);
      const newerThanWatermark = (activity.newestMessageAtMs ?? 0) > sweep.coveredSinceMs;

      expect(channel.recentMessageCount).toBe(channel.sampledMessageCount);
      expect(channel.sampledMessageCount ?? 0).toBeLessThanOrEqual(activity.recentMessageCount);
      expect((channel.sampledMessageCount ?? 0) > 0).toBe(
        newerThanWatermark && activity.recentMessageCount > 0,
      );
      expect(channel.newestMessageAtMs).toBe(
        newerThanWatermark ? activity.newestMessageAtMs : null,
      );
      expect(channel.activeDaysInWindow).toBeNull();
    });
    Array.forEach(probed, (channel) => {
      const { activity } = goldOf(workspace, channel.sourceChannelId);

      expect(channel.isArchived).toBe(false);
      expect(channel.recentMessageCount).toBe(activity.recentMessageCount);
      expect(channel.sampledMessageCount).toBe(
        Math.min(PROBE_SAMPLE_SIZE, activity.recentMessageCount),
      );
    });

    const unprobed = Array.filter(
      swept,
      (channel) => channel.recentMessageCount === 0 && !channel.isArchived,
    );
    const probedPlain = Array.filter(probed, (channel) => !looksLikeFeed(channel));
    const lowestPlain = Math.min(
      ...Array.map(probedPlain, (channel) => impactOf(workspace, channel)),
    );

    if (Array.some(unprobed, looksLikeFeed)) expect(probedPlain).toHaveLength(0);
    Array.forEach(
      Array.filter(unprobed, (channel) => !looksLikeFeed(channel)),
      (channel) => {
        expect(impactOf(workspace, channel)).toBeLessThanOrEqual(lowestPlain);
      },
    );
  });

  it.live("never proves a channel with messages in the window inactive at any size", () =>
    Effect.forEach([120, 400, 905, 2000] as const, (channelCount: WorkspaceChannelCount) =>
      Effect.gen(function* () {
        const [elapsed, workspaces] = yield* Effect.timed(
          Effect.sync(() =>
            Array.map([1, 2, 3], (seed) =>
              generateWorkspace({ seed, channelCount, reveal: SAMPLE }),
            ),
          ),
        );

        expect(Duration.toMillis(elapsed)).toBeLessThan(6000);
        Array.forEach(workspaces, (workspace) => {
          const windowStartMs = windowStartOf(workspace.input);

          Array.forEach(workspace.input.channels, (channel) => {
            const { activity } = goldOf(workspace, channel.sourceChannelId);

            expect(provesInactive(channel, windowStartMs) && activity.recentMessageCount > 0).toBe(
              false,
            );
          });
        });
      }),
    ),
  );

  it("proves every silent channel inactive once the sweep exhausts the window", () => {
    const workspace = generateWorkspace({
      seed: 5,
      channelCount: 120,
      reveal: { ...SAMPLE, sweepPages: 100_000, probeBudget: 0 },
    });
    const sweep = Option.getOrThrow(Option.fromNullable(workspace.sweep));
    const windowStartMs = windowStartOf(workspace.input);

    expect(sweep).toMatchObject({ exhausted: true, coveredSinceMs: windowStartMs, probed: 0 });
    expect(sweep.pages).toBeLessThan(100_000);
    Array.forEach(workspace.input.channels, (channel) => {
      const { activity, authorship } = goldOf(workspace, channel.sourceChannelId);

      expect(provesInactive(channel, windowStartMs)).toBe(activity.recentMessageCount === 0);
      expect(channel).toMatchObject({
        recentMessageCount: activity.recentMessageCount,
        sampledMessageCount: activity.recentMessageCount,
        botMessageCount: authorship.botMessageCount,
        humanAuthorCount: authorship.humanAuthorCount,
      });
    });
  });

  it("stops paging once every channel has been seen or probed", () => {
    const workspace = generateWorkspace({
      seed: 5,
      channelCount: 120,
      reveal: { ...SAMPLE, sweepPages: 100_000 },
    });
    const sweep = Option.getOrThrow(Option.fromNullable(workspace.sweep));
    const windowStartMs = windowStartOf(workspace.input);

    expect(sweep.exhausted).toBe(false);
    expect(sweep.coveredSinceMs).toBeGreaterThan(windowStartMs);
    expect(sweep.probed).toBeLessThanOrEqual(DEFAULT_PROBE_BUDGET);
    expect(sweep.pages - sweep.probed).toBeLessThanOrEqual(1);
    Array.forEach(workspace.input.channels, (channel) => {
      const { activity } = goldOf(workspace, channel.sourceChannelId);
      const seen = (channel.recentMessageCount ?? 0) > 0;
      const probed = channel.activityCoveredSinceMs === windowStartMs;

      expect(channel.isArchived || seen || probed).toBe(true);
      expect(provesInactive(channel, windowStartMs) && activity.recentMessageCount > 0).toBe(false);
    });
  });

  it("reaches nothing without pages and leaves activity unproven outside the probes", () => {
    const workspace = generateWorkspace({
      seed: 5,
      channelCount: 120,
      reveal: { ...SAMPLE, sweepPages: 0, probeBudget: 5 },
    });
    const sweep = Option.getOrThrow(Option.fromNullable(workspace.sweep));
    const windowStartMs = windowStartOf(workspace.input);

    expect(sweep).toMatchObject({ reached: 0, probed: 5, coveredSinceMs: workspace.input.nowMs });
    expect(
      Array.filter(
        workspace.input.channels,
        (channel) => channel.activityCoveredSinceMs === windowStartMs,
      ),
    ).toHaveLength(5);
  });

  it("sets the watermark at the budget's oldest message and probes in impact order", () => {
    const sweptOnly = revealSample({
      input: HAND_BUILT_INPUT,
      gold: HAND_BUILT_GOLD,
      sweepPages: 1,
      probeBudget: 0,
    });
    const probedToo = revealSample({
      input: HAND_BUILT_INPUT,
      gold: HAND_BUILT_GOLD,
      sweepPages: 1,
      probeBudget: 1,
    });
    const [newer, older] = sweptOnly.input.channels;
    const [, probedOlder] = probedToo.input.channels;
    const tenDaysAgo = NOW_MS - 10 * DAY_MS;

    expect(sweptOnly.sweep.coveredSinceMs - tenDaysAgo).toBeLessThan(1000);
    expect(sweptOnly.sweep.coveredSinceMs).toBeGreaterThanOrEqual(tenDaysAgo);
    expect(newer).toMatchObject({ recentMessageCount: 100, sampledMessageCount: 100 });
    expect(older).toMatchObject({
      recentMessageCount: 0,
      newestMessageAtMs: null,
      activityCoveredSinceMs: sweptOnly.sweep.coveredSinceMs,
    });
    expect(probedOlder).toMatchObject({
      recentMessageCount: 100,
      sampledMessageCount: PROBE_SAMPLE_SIZE,
      newestMessageAtMs: tenDaysAgo,
      activityCoveredSinceMs: NOW_MS - 90 * DAY_MS,
    });
  });
});

describe("sweep alternation", () => {
  const input: GroupingInput = {
    ...HAND_BUILT_INPUT,
    channels: [
      handBuiltChannel("CNEW", ["U1"]),
      handBuiltChannel("COLD", ["U1", "U2"]),
      handBuiltChannel("CSILENT", ["U1"]),
    ],
  };
  const workspaceGold = { ...HAND_BUILT_GOLD, CSILENT: gold({ recentMessageCount: 0 }) };

  it("spends a probe between pages on a channel the next page would have reached", () => {
    const { input: revealed, sweep } = revealSample({
      input,
      gold: workspaceGold,
      sweepPages: 2,
      probeBudget: 1,
    });
    const [newer, older, silent] = revealed.channels;
    const windowStartMs = windowStartOf(input);

    expect(sweep).toMatchObject({ pages: 2, probed: 1, exhausted: true, reached: 2 });
    expect(newer).toMatchObject({ recentMessageCount: 100, sampledMessageCount: 100 });
    expect(older).toMatchObject({
      recentMessageCount: 100,
      sampledMessageCount: PROBE_SAMPLE_SIZE,
      activityCoveredSinceMs: windowStartMs,
    });
    expect(silent).toMatchObject({ recentMessageCount: 0, activityCoveredSinceMs: windowStartMs });
  });

  it("leaves the last unseen channel unproven when the time box ends before the window does", () => {
    const { input: revealed, sweep } = revealSample({
      input,
      gold: workspaceGold,
      sweepPages: 1,
      probeBudget: 1,
    });
    const [, older, silent] = revealed.channels;
    const windowStartMs = windowStartOf(input);

    expect(sweep).toMatchObject({ pages: 1, probed: 1, exhausted: false, reached: 1 });
    expect(older?.activityCoveredSinceMs).toBe(windowStartMs);
    expect(silent?.recentMessageCount).toBe(0);
    expect(silent?.activityCoveredSinceMs).toBeGreaterThan(windowStartMs);
    expect(silent && provesInactive(silent, windowStartMs)).toBe(false);
  });

  it("stops probing once the pages have covered the whole window", () => {
    const { sweep } = revealSample({ input, gold: workspaceGold, sweepPages: 5, probeBudget: 5 });

    expect(sweep).toMatchObject({ pages: 2, probed: 1, exhausted: true });
  });
});

describe("scaled sweep budget", () => {
  it.each([
    [120, 22, 22],
    [400, 50, 50],
    [905, 101, 100],
    [2000, 210, 210],
  ])("fits the member fetch plus the grace period at %i channels", (channels, pages, probes) => {
    expect(scaledSweepBudget(channels)).toEqual({ sweepPages: pages, probeBudget: probes });
  });
});

describe("sampled authorship", () => {
  const alerts = (newestMessageAtMs: number): GoldChannel => ({
    ...gold({ newestMessageAtMs, recentMessageCount: 400 }),
    authorship: { botMessageCount: 300, humanAuthorCount: 5, botNames: ["PagerDuty"] },
  });
  const samples = Array.map(Array.range(1, 400), (channel) =>
    sampledAuthorship({ gold: alerts(NOW_MS - channel * 7919), size: PROBE_SAMPLE_SIZE }),
  );

  it("reads the whole channel exactly and an empty sample as nothing", () => {
    const feed = {
      ...gold({}),
      authorship: { botMessageCount: 95, humanAuthorCount: 1, botNames: ["Sentry"] },
    };

    expect(sampledAuthorship({ gold: feed, size: 100 })).toEqual({
      sampledMessageCount: 100,
      botMessageCount: 95,
      humanAuthorCount: 1,
      botNames: ["Sentry"],
    });
    expect(sampledAuthorship({ gold: feed, size: 0 })).toEqual({
      sampledMessageCount: 0,
      botMessageCount: 0,
      humanAuthorCount: 0,
      botNames: [],
    });
    expect(
      sampledAuthorship({
        gold: {
          ...gold({ recentMessageCount: 0 }),
          authorship: { botMessageCount: 0, humanAuthorCount: 0, botNames: [] },
        },
        size: 0,
      }),
    ).toEqual({ sampledMessageCount: 0, botMessageCount: 0, humanAuthorCount: 0, botNames: [] });
  });

  it("draws the same sample for the same channel and never more than the channel holds", () => {
    const channel = alerts(NOW_MS);

    expect(sampledAuthorship({ gold: channel, size: 20 })).toEqual(
      sampledAuthorship({ gold: channel, size: 20 }),
    );
    Array.forEach(samples, ({ sampledMessageCount, botMessageCount, humanAuthorCount }) => {
      expect(sampledMessageCount).toBe(PROBE_SAMPLE_SIZE);
      expect(botMessageCount).toBeGreaterThanOrEqual(0);
      expect(botMessageCount).toBeLessThanOrEqual(PROBE_SAMPLE_SIZE);
      expect(humanAuthorCount).toBeLessThanOrEqual(
        Math.min(5, PROBE_SAMPLE_SIZE - botMessageCount),
      );
      expect(humanAuthorCount > 0).toBe(botMessageCount < PROBE_SAMPLE_SIZE);
    });
  });

  it("extends a smaller sample of the newest messages into a larger one", () => {
    const channel = alerts(NOW_MS);
    const twenty = sampledAuthorship({ gold: channel, size: 20 });
    const forty = sampledAuthorship({ gold: channel, size: 40 });

    expect(forty.botMessageCount).toBeGreaterThanOrEqual(twenty.botMessageCount);
    expect(forty.botMessageCount - twenty.botMessageCount).toBeLessThanOrEqual(20);
    expect(forty.humanAuthorCount).toBeGreaterThanOrEqual(twenty.humanAuthorCount);
  });

  it("scatters a 75% bot share around its true value, sometimes past the feed threshold", () => {
    const shares = Array.map(
      samples,
      ({ botMessageCount, sampledMessageCount }) => botMessageCount / sampledMessageCount,
    );
    const mean = Array.reduce(shares, 0, (sum, share) => sum + share) / shares.length;
    const pastThreshold = Array.filter(shares, (share) => share >= BOT_FEED_MIN_BOT_SHARE);

    expect(mean).toBeGreaterThan(0.72);
    expect(mean).toBeLessThan(0.78);
    expect(Math.min(...shares)).toBeLessThan(0.6);
    expect(pastThreshold.length).toBeGreaterThan(0);
    expect(pastThreshold.length).toBeLessThan(samples.length / 2);
  });

  it("generates alert channels whose bot share sits near the feed threshold", () => {
    const workspace = generateWorkspace({ seed: 1, channelCount: 905 });
    const borderline = Array.filter(Record.values(workspace.gold), (channel) => {
      const share = channel.authorship.botMessageCount / channel.activity.recentMessageCount;

      return channel.kind === "humanAlerts" && share > 0.65 && share < 0.85;
    });

    expect(borderline.length).toBeGreaterThan(0);
    Array.forEach(borderline, (channel) => {
      expect(channel.skipReason).not.toBe("botFeed");
    });
  });
});
