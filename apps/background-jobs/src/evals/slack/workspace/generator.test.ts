import type {
  GeneratedWorkspace,
  GoldChannel,
  WorkspaceChannelCount,
} from "#evals/slack/workspace/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Duration, Effect, HashSet, Option, Order, Record } from "effect";
import { DEFAULT_PROBE_BUDGET, DEFAULT_SWEEP_PAGES } from "#evals/slack/workspace/evidence";
import { generateWorkspace } from "#evals/slack/workspace/generator";

const SIZES: ReadonlyArray<WorkspaceChannelCount> = [120, 400, 905, 2000];

const goldOf = (workspace: GeneratedWorkspace, id: string) =>
  Option.getOrThrow(Record.get(workspace.gold, id));

const channelsWhere = (workspace: GeneratedWorkspace, predicate: (gold: GoldChannel) => boolean) =>
  Array.filter(workspace.input.channels, (channel) =>
    predicate(goldOf(workspace, channel.sourceChannelId)),
  );

const jaccard = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) => {
  const leftSet = HashSet.fromIterable(left);
  const rightSet = HashSet.fromIterable(right);
  const union = HashSet.size(HashSet.union(leftSet, rightSet));

  return union === 0 ? 0 : HashSet.size(HashSet.intersection(leftSet, rightSet)) / union;
};

const meanOf = (values: ReadonlyArray<number>) =>
  Array.reduce(values, 0, (sum, value) => sum + value) / Math.max(1, values.length);

const idsOf = (people: ReadonlyArray<{ readonly sourceUserId: string }>) =>
  HashSet.fromIterable(Array.map(people, (person) => person.sourceUserId));

const activeHumansOf = (workspace: GeneratedWorkspace) =>
  idsOf(Array.filter(workspace.input.people, (person) => !(person.isBot || person.isDeleted)));

const botsOf = (workspace: GeneratedWorkspace) =>
  idsOf(Array.filter(workspace.input.people, (person) => person.isBot));

const countIn = (ids: ReadonlyArray<string>, set: HashSet.HashSet<string>) =>
  Array.filter(ids, (id) => HashSet.has(set, id)).length;

const SAMPLE = {
  mode: "sample",
  sweepPages: DEFAULT_SWEEP_PAGES,
  probeBudget: DEFAULT_PROBE_BUDGET,
} as const;

const EXPORT = { ...SAMPLE, mode: "export" } as const;

describe("generateWorkspace", () => {
  it("is deterministic for a seed and varies across seeds", () => {
    const first = JSON.stringify(generateWorkspace({ seed: 7, channelCount: 400 }));
    const second = JSON.stringify(generateWorkspace({ seed: 7, channelCount: 400 }));
    const other = JSON.stringify(generateWorkspace({ seed: 8, channelCount: 400 }));

    expect(second).toBe(first);
    expect(other).not.toBe(first);
  });

  it.live("generates every size with exact channel counts within two seconds", () =>
    Effect.forEach(SIZES, (channelCount) =>
      Effect.gen(function* () {
        const [elapsed, workspace] = yield* Effect.timed(
          Effect.sync(() => generateWorkspace({ seed: 11, channelCount })),
        );
        const ids = Array.map(workspace.input.channels, (channel) => channel.sourceChannelId);
        const names = Array.map(workspace.input.channels, (channel) => channel.name);

        expect(Duration.toMillis(elapsed)).toBeLessThan(2000);
        expect(workspace.input.channels).toHaveLength(channelCount);
        expect(HashSet.size(HashSet.fromIterable(ids))).toBe(channelCount);
        expect(HashSet.size(HashSet.fromIterable(names))).toBe(channelCount);
        expect(workspace.input.people.length).toBe(Math.min(1500, Math.round(channelCount * 1.5)));
        expect(Array.sort(Record.keys(workspace.gold), Order.string)).toEqual(
          Array.sort(ids, Order.string),
        );
      }),
    ),
  );

  it("labels every channel consistently with its disposition", () => {
    const workspace = generateWorkspace({ seed: 3, channelCount: 905 });

    Array.forEach(Record.values(workspace.gold), (gold) => {
      expect(gold.disposition === "skip").toBe(gold.circle === null);
      expect(gold.disposition === "skip").toBe(gold.skipReason !== null);
      expect(gold.important && gold.disposition !== "circle").toBe(false);
      expect(gold.disposition !== "fold" || ["project", "incident"].includes(gold.kind)).toBe(true);
      expect(gold.skipReason !== "inactive" || gold.activity.recentMessageCount === 0).toBe(true);
      expect(gold.activity.activeDaysInWindow).toBeLessThanOrEqual(workspace.input.windowDays);
      expect(gold.activity.activeDaysInWindow === 0).toBe(gold.activity.recentMessageCount === 0);
      expect(gold.activity.oldestInWindowAtMs === null).toBe(
        gold.activity.recentMessageCount === 0,
      );
    });
  });

  it("gives every live, kept channel a gold circle and labels inactive only from zero messages", () => {
    const workspace = generateWorkspace({ seed: 5, channelCount: 905 });

    Array.forEach(workspace.input.channels, (channel) => {
      const gold = goldOf(workspace, channel.sourceChannelId);
      const skippedForEvidence = gold.skipReason !== null && gold.skipReason !== "inactive";

      expect(gold.skipReason === "inactive").toBe(
        !(skippedForEvidence || gold.disposition === "fold" || channel.isGeneral) &&
          gold.activity.recentMessageCount === 0,
      );
      expect(gold.circle !== null).toBe(gold.skipReason === null);
    });
  });

  it("covers every channel kind and every disposition at 905 channels", () => {
    const workspace = generateWorkspace({ seed: 6, channelCount: 905 });
    const gold = Record.values(workspace.gold);
    const kinds = HashSet.fromIterable(Array.map(gold, ({ kind }) => kind));
    const reasons = HashSet.fromIterable(Array.map(gold, ({ skipReason }) => skipReason));

    expect(HashSet.size(kinds)).toBe(21);
    expect(HashSet.size(reasons)).toBe(5);
    expect(
      Array.some(
        gold,
        (channel) => channel.kind === "incident" && channel.disposition === "circle",
      ),
    ).toBe(true);
  });

  it("keeps generic social together, topical social apart and company-wide channels in company", () => {
    const workspace = generateWorkspace({ seed: 9, channelCount: 905 });
    const circlesOf = (kind: GoldChannel["kind"]) =>
      Array.dedupe(
        Array.filterMap(Record.values(workspace.gold), (gold) =>
          Option.filter(Option.fromNullable(gold.circle), () => gold.kind === kind),
        ),
      );

    expect(circlesOf("socialGeneral")).toEqual(["social:general"]);
    expect(circlesOf("company")).toEqual(["company"]);
    expect(circlesOf("general")).toEqual(["company"]);
    expect(circlesOf("socialTopic").length).toBeGreaterThan(5);
    expect(
      Array.every(
        circlesOf("socialTopic"),
        (circle) => circle.startsWith("social:") && circle !== "social:general",
      ),
    ).toBe(true);
  });

  it("gives team channels far more shared members than unrelated team channels", () => {
    const workspace = generateWorkspace({ seed: 13, channelCount: 400, reveal: EXPORT });
    const teamChannels = channelsWhere(
      workspace,
      (gold) => (gold.kind === "team" || gold.kind === "teamHome") && gold.circle !== null,
    );
    const circleOf = (id: string) => goldOf(workspace, id).circle;
    const pairs = Array.flatMap(teamChannels, (left, index) =>
      Array.map(Array.drop(teamChannels, index + 1), (right) => ({
        same: circleOf(left.sourceChannelId) === circleOf(right.sourceChannelId),
        overlap: jaccard(left.memberSourceIds, right.memberSourceIds),
      })),
    );
    const same = meanOf(
      Array.map(
        Array.filter(pairs, (pair) => pair.same),
        (pair) => pair.overlap,
      ),
    );
    const different = meanOf(
      Array.map(
        Array.filter(pairs, (pair) => !pair.same),
        (pair) => pair.overlap,
      ),
    );

    expect(same).toBeGreaterThan(different * 4);
  });

  it("puts external members in Slack Connect channels and active humans in every feed", () => {
    const workspace = generateWorkspace({ seed: 17, channelCount: 400, reveal: EXPORT });
    const people = idsOf(workspace.input.people);
    const bots = botsOf(workspace);
    const humans = activeHumansOf(workspace);

    Array.forEach(
      channelsWhere(workspace, (gold) => gold.kind === "slackConnect"),
      (channel) => {
        expect(Array.some(channel.memberSourceIds, (id) => !HashSet.has(people, id))).toBe(true);
      },
    );
    Array.forEach(
      channelsWhere(workspace, (gold) => gold.kind === "appFeed"),
      (channel) => {
        expect(countIn(channel.memberSourceIds, bots)).toBeGreaterThan(0);
      },
    );
    Array.forEach(
      channelsWhere(workspace, (gold) => gold.kind === "webhookFeed"),
      (channel) => {
        expect(countIn(channel.memberSourceIds, bots)).toBe(0);
      },
    );
    Array.forEach(
      channelsWhere(workspace, (gold) => gold.skipReason === "botFeed"),
      (channel) => {
        expect(countIn(channel.memberSourceIds, humans)).toBeGreaterThan(0);
      },
    );
  });

  it("makes every feed post in the window and almost only through apps", () => {
    const workspace = generateWorkspace({ seed: 19, channelCount: 905 });
    const feeds = channelsWhere(workspace, (gold) => gold.skipReason === "botFeed");

    expect(feeds.length).toBeGreaterThan(30);
    Array.forEach(feeds, (channel) => {
      const { activity, authorship } = goldOf(workspace, channel.sourceChannelId);

      expect(activity.recentMessageCount).toBeGreaterThan(0);
      expect(authorship.botMessageCount / activity.recentMessageCount).toBeGreaterThanOrEqual(0.9);
      expect(authorship.humanAuthorCount).toBeLessThanOrEqual(1);
      expect(authorship.botNames.length).toBeGreaterThan(0);
    });
  });

  it("keeps human alert and feed-worded channels as people channels in a circle", () => {
    const workspace = generateWorkspace({ seed: 23, channelCount: 905, reveal: EXPORT });
    const humans = activeHumansOf(workspace);
    const alerts = channelsWhere(workspace, (gold) => gold.kind === "humanAlerts");
    const updates = channelsWhere(workspace, (gold) => gold.kind === "humanUpdates");

    expect(alerts.length).toBeGreaterThan(5);
    expect(updates.length).toBeGreaterThan(3);
    Array.forEach(alerts, (channel) => {
      const gold = goldOf(workspace, channel.sourceChannelId);

      expect(gold.disposition).toBe("circle");
      expect(countIn(channel.memberSourceIds, humans)).toBeGreaterThanOrEqual(3);
      expect(gold.authorship.humanAuthorCount).toBeGreaterThanOrEqual(3);
      expect(gold.authorship.botMessageCount / gold.activity.recentMessageCount).toBeLessThan(0.8);
      expect(gold.authorship.botNames.length).toBeGreaterThan(0);
    });
    Array.forEach(updates, (channel) => {
      const gold = goldOf(workspace, channel.sourceChannelId);

      expect(gold.disposition).toBe("circle");
      expect(gold.authorship.humanAuthorCount).toBeGreaterThanOrEqual(2);
      expect(gold.authorship.botMessageCount / gold.activity.recentMessageCount).toBeLessThan(0.3);
    });
  });

  it("labels dormant channels with people inactive because their last message predates the window", () => {
    const workspace = generateWorkspace({ seed: 29, channelCount: 905, reveal: EXPORT });
    const humans = activeHumansOf(workspace);
    const windowStartMs = workspace.input.nowMs - workspace.input.windowDays * 86_400_000;
    const dormant = channelsWhere(workspace, (gold) => gold.kind === "dormant");

    expect(dormant.length).toBeGreaterThan(10);
    Array.forEach(dormant, (channel) => {
      const gold = goldOf(workspace, channel.sourceChannelId);

      expect(gold.skipReason).toBe("inactive");
      expect(countIn(channel.memberSourceIds, humans)).toBeGreaterThan(0);
      expect(gold.activity.newestMessageAtMs ?? windowStartMs).toBeLessThan(windowStartMs);
    });
  });

  it("keeps authorship within the channel's messages and members", () => {
    const workspace = generateWorkspace({ seed: 31, channelCount: 400, reveal: EXPORT });
    const bots = botsOf(workspace);

    Array.forEach(workspace.input.channels, (channel) => {
      const { activity, authorship } = goldOf(workspace, channel.sourceChannelId);
      const posters = channel.memberSourceIds.length - countIn(channel.memberSourceIds, bots);

      expect(authorship.botMessageCount).toBeLessThanOrEqual(activity.recentMessageCount);
      expect(authorship.humanAuthorCount).toBeLessThanOrEqual(posters);
      expect(authorship.humanAuthorCount).toBeLessThanOrEqual(
        activity.recentMessageCount - authorship.botMessageCount,
      );
      expect(authorship.botMessageCount === 0).toBe(authorship.botNames.length === 0);
    });
  });

  it("hides membership of a few placeable channels over OAuth but never in an export", () => {
    const oauth = generateWorkspace({ seed: 37, channelCount: 905, reveal: SAMPLE });
    const exported = generateWorkspace({ seed: 37, channelCount: 905, reveal: EXPORT });
    const unknown = Array.filter(oauth.input.channels, (channel) => channel.membersUnknown);

    expect(unknown.length).toBe(27);
    Array.forEach(unknown, (channel) => {
      expect(channel.memberSourceIds).toEqual([]);
      expect(channel.memberCount).toBeGreaterThan(0);
      expect(goldOf(oauth, channel.sourceChannelId).disposition).toBe("circle");
    });
    expect(Array.some(exported.input.channels, (channel) => channel.membersUnknown)).toBe(false);
    expect(exported.gold).toEqual(oauth.gold);
  });

  it("includes a workspace without a general channel among the first seeds", () => {
    const withoutGeneral = Array.findFirst(Array.range(1, 40), (seed) =>
      Array.every(
        generateWorkspace({ seed, channelCount: 120 }).input.channels,
        (channel) => !channel.isGeneral,
      ),
    );

    expect(Option.isSome(withoutGeneral)).toBe(true);
  });
});
