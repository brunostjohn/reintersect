import type { GroupingChannel } from "@reintersect/chat-import/grouping";
import type { NormalizedProposalFold, ProposalSkip } from "@reintersect/chat-import/proposal";
import type { GeneratedWorkspace, GoldChannel, ScoredProposal } from "#evals/slack/workspace/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option, Record } from "effect";
import { HIDDEN_EVIDENCE } from "#evals/slack/workspace/evidence";
import { generateWorkspace } from "#evals/slack/workspace/generator";
import { scoreGrouping, summarizeGroupingScores } from "#evals/slack/workspace/groupingScore";
import { createPrng } from "#evals/slack/workspace/prng";

const goldEntries = (workspace: GeneratedWorkspace) =>
  Array.map(workspace.input.channels, (channel) => ({
    id: channel.sourceChannelId,
    gold: Option.getOrThrow(Record.get(workspace.gold, channel.sourceChannelId)),
  }));

const perfectProposal = (workspace: GeneratedWorkspace): ScoredProposal => {
  const entries = goldEntries(workspace);
  const hasGeneral = Array.some(workspace.input.channels, (channel) => channel.isGeneral);
  const byCircle = Array.groupBy(
    Array.filter(entries, ({ gold }) => gold.disposition === "circle"),
    ({ gold }) => gold.circle ?? "",
  );
  const circles = Record.keys(byCircle);
  const groups = Array.map(Record.toEntries(byCircle), ([circle, members]) => ({
    name: circle,
    emoji: "💬",
    channelIds: Array.map(members, ({ id }) => id),
    reason: "",
    isGeneral: hasGeneral && circle === "company",
  }));
  const folds = Array.filterMap(entries, ({ id, gold }) =>
    Option.map(
      Option.filter(Option.fromNullable(gold.circle), () => gold.disposition === "fold"),
      (circle): NormalizedProposalFold => ({
        channelId: id,
        groupIndex: circles.indexOf(circle),
        reason: "",
      }),
    ),
  );
  const skipped = Array.filterMap(entries, ({ id, gold }) =>
    Option.map(
      Option.fromNullable(gold.skipReason),
      (reason): ProposalSkip => ({ channelId: id, reason }),
    ),
  );

  return { groups, folds, skipped, reviewChannelIds: [] };
};

const fakeChannel = (
  sourceChannelId: string,
  overrides: Partial<GroupingChannel> = {},
): GroupingChannel => ({
  sourceChannelId,
  name: sourceChannelId.toLowerCase(),
  topic: "",
  purpose: "",
  memberCount: 3,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  memberSourceIds: [],
  membersUnknown: false,
  sourceCreatedAtMs: null,
  kind: "text",
  categoryName: null,
  ...HIDDEN_EVIDENCE,
  ...overrides,
});

const fakeGold = (overrides: Partial<GoldChannel>): GoldChannel => ({
  kind: "team",
  circle: "team:backend",
  disposition: "circle",
  skipReason: null,
  important: false,
  activity: {
    newestMessageAtMs: null,
    oldestInWindowAtMs: null,
    activeDaysInWindow: 1,
    recentMessageCount: 1,
  },
  authorship: { botMessageCount: 0, humanAuthorCount: 1, botNames: [] },
  ...overrides,
});

const SILENT_ACTIVITY = {
  newestMessageAtMs: null,
  oldestInWindowAtMs: null,
  activeDaysInWindow: 0,
  recentMessageCount: 0,
};

const inactive = fakeGold({
  kind: "dormant",
  circle: null,
  disposition: "skip",
  skipReason: "inactive",
  activity: SILENT_ACTIVITY,
});

const handBuilt: GeneratedWorkspace = {
  workspaceName: "Handbuilt",
  input: {
    providerLabel: "Slack",
    channels: Array.map(["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8"], (id) =>
      fakeChannel(id, { isGeneral: id === "C1" }),
    ),
    people: [],
    nowMs: 0,
    windowDays: 90,
  },
  gold: {
    C1: fakeGold({ kind: "general", circle: "company" }),
    C2: fakeGold({}),
    C3: fakeGold({}),
    C4: fakeGold({ kind: "incident", disposition: "fold" }),
    C5: fakeGold({ kind: "incident", circle: "company", disposition: "fold" }),
    C6: inactive,
    C7: inactive,
    C8: fakeGold({ kind: "webhookFeed", circle: null, disposition: "skip", skipReason: "botFeed" }),
  },
  sweep: null,
};

const FLAG_GOLD: Readonly<Record<string, GoldChannel>> = {
  A1: fakeGold({ circle: "team:a" }),
  A2: fakeGold({ circle: "team:a" }),
  A3: fakeGold({ circle: "team:a" }),
  B1: fakeGold({ circle: "team:b" }),
  B2: fakeGold({ circle: "team:b" }),
  F1: fakeGold({ kind: "incident", circle: "team:b", disposition: "fold" }),
  X1: inactive,
  X2: inactive,
};

const flagWorkspace: GeneratedWorkspace = {
  workspaceName: "Flags",
  input: {
    providerLabel: "Slack",
    channels: Array.map(Record.keys(FLAG_GOLD), (id) => fakeChannel(id)),
    people: [],
    nowMs: 0,
    windowDays: 90,
  },
  gold: FLAG_GOLD,
  sweep: null,
};

const flagProposal = (reviewChannelIds: ReadonlyArray<string>): ScoredProposal => ({
  groups: [
    { name: "A", emoji: "💬", channelIds: ["A1", "A2", "B1"], reason: "", isGeneral: false },
    { name: "Mixed", emoji: "💬", channelIds: ["B2", "A3", "X1"], reason: "", isGeneral: false },
  ],
  folds: [{ channelId: "F1", groupIndex: 0, reason: "" }],
  skipped: [{ channelId: "X2", reason: "inactive" }],
  reviewChannelIds,
});

describe("scoreGrouping", () => {
  it("scores a proposal built from gold as perfect", () => {
    const workspace = generateWorkspace({ seed: 4, channelCount: 400 });
    const score = scoreGrouping({ workspace, result: perfectProposal(workspace) });

    expect(score.pairwise.f1).toBe(1);
    expect(score.ari).toBe(1);
    expect(score.coverage).toMatchObject({ everyChannelOnce: true, generalConsistent: true });
    expect(score.coverage.groups).toBe(score.coverage.goldCircles);
    expect([score.inactive.f1, score.fold.f1, score.botFeed.f1]).toEqual([1, 1, 1]);
    expect(score.fold.targetAccuracy).toBe(1);
    expect(score.archived.accuracy).toBe(1);
    expect(score.placement).toMatchObject({ coverage: 1, lostTo: {} });
    expect(score.placement.placed).toBe(score.placement.placeable);
    expect(score.flags).toMatchObject({ flagged: 0, wrong: 0, rate: 0, precision: 1 });
    expect(score.flags.wrongUnflaggedRate).toBe(0);
  });

  it("scores a shuffled proposal low", () => {
    const workspace = generateWorkspace({ seed: 4, channelCount: 400 });
    const perfect = perfectProposal(workspace);
    const prng = createPrng(99);
    const ids = prng.shuffle(Array.flatMap(perfect.groups, (group) => group.channelIds));
    const shuffled = Array.map(perfect.groups, (group, index) => ({
      ...group,
      channelIds: Array.filter(ids, (_id, position) => position % perfect.groups.length === index),
    }));
    const score = scoreGrouping({
      workspace,
      result: {
        ...perfect,
        groups: Array.filterMap(shuffled, (group) =>
          Array.match(group.channelIds, {
            onEmpty: () => Option.none(),
            onNonEmpty: (channelIds) => Option.some({ ...group, channelIds }),
          }),
        ),
      },
    });

    expect(score.pairwise.f1).toBeLessThan(0.2);
    expect(Math.abs(score.ari)).toBeLessThan(0.05);
  });

  it("measures inactive, fold, bot feed and coverage on a hand-built case", () => {
    const score = scoreGrouping({
      workspace: handBuilt,
      result: {
        groups: [
          { name: "General", emoji: "💬", channelIds: ["C1"], reason: "", isGeneral: true },
          { name: "Backend", emoji: "🛠️", channelIds: ["C2", "C3"], reason: "", isGeneral: false },
        ],
        folds: [
          { channelId: "C4", groupIndex: 0, reason: "" },
          { channelId: "C5", groupIndex: 0, reason: "" },
          { channelId: "C6", groupIndex: 1, reason: "" },
        ],
        skipped: [
          { channelId: "C7", reason: "inactive" },
          { channelId: "C8", reason: "inactive" },
          { channelId: "C9", reason: "empty" },
        ],
        reviewChannelIds: [],
      },
    });

    expect(score.inactive).toMatchObject({
      gold: 2,
      predicted: 2,
      truePositives: 1,
      precision: 0.5,
      recall: 0.5,
    });
    expect(score.fold).toMatchObject({
      gold: 2,
      predicted: 3,
      truePositives: 2,
      recall: 1,
      targetChecked: 2,
      targetCorrect: 1,
      targetAccuracy: 0.5,
    });
    expect(score.fold.precision).toBeCloseTo(2 / 3);
    expect(score.botFeed).toMatchObject({ gold: 1, predicted: 0, precision: 1, recall: 0, f1: 0 });
    expect(score.pairwise).toMatchObject({ goldPairs: 1, predictedPairs: 1, truePositives: 1 });
    expect(score.coverage).toMatchObject({
      everyChannelOnce: false,
      missing: 0,
      unknown: 1,
      duplicated: 0,
      generalConsistent: true,
    });
  });

  it("counts placeable channels that ended in a circle or fold and what took the rest", () => {
    const score = scoreGrouping({
      workspace: handBuilt,
      result: {
        groups: [
          { name: "General", emoji: "💬", channelIds: ["C1"], reason: "", isGeneral: true },
          { name: "Backend", emoji: "🛠️", channelIds: ["C2"], reason: "", isGeneral: false },
        ],
        folds: [{ channelId: "C4", groupIndex: 1, reason: "" }],
        skipped: [
          { channelId: "C3", reason: "botFeed" },
          { channelId: "C6", reason: "inactive" },
          { channelId: "C7", reason: "inactive" },
          { channelId: "C8", reason: "botFeed" },
        ],
        reviewChannelIds: [],
      },
    });

    expect(score.placement).toEqual({
      placeable: 5,
      placed: 3,
      coverage: 0.6,
      lostTo: { botFeed: 1, missing: 1 },
    });
    expect(score.inactive).toMatchObject({ precision: 1, recall: 1 });
    expect(score.botFeed).toMatchObject({ predicted: 2, truePositives: 1, precision: 0.5 });
  });

  it("accepts a true evidence skip for a silent or archived gold fold but not for a live one", () => {
    const silentFold = fakeGold({
      kind: "project",
      disposition: "fold",
      activity: SILENT_ACTIVITY,
    });
    const workspace: GeneratedWorkspace = {
      ...handBuilt,
      input: {
        ...handBuilt.input,
        channels: [
          fakeChannel("F1"),
          fakeChannel("F2", { isArchived: true }),
          fakeChannel("F3"),
          fakeChannel("K1"),
        ],
      },
      gold: {
        F1: silentFold,
        F2: fakeGold({ kind: "project", disposition: "fold" }),
        F3: fakeGold({ kind: "incident", disposition: "fold" }),
        K1: fakeGold({}),
      },
    };
    const score = scoreGrouping({
      workspace,
      result: {
        groups: [{ name: "Backend", emoji: "🛠️", channelIds: ["K1"], reason: "", isGeneral: false }],
        folds: [],
        skipped: [
          { channelId: "F1", reason: "inactive" },
          { channelId: "F2", reason: "archived" },
          { channelId: "F3", reason: "inactive" },
        ],
        reviewChannelIds: [],
      },
    });

    expect(score.placement).toEqual({
      placeable: 2,
      placed: 1,
      coverage: 0.5,
      lostTo: { inactive: 1 },
    });
    expect(score.inactive).toMatchObject({
      gold: 0,
      predicted: 2,
      truePositives: 0,
      silentPredicted: 1,
      precision: 0.5,
    });
    expect(score.fold).toMatchObject({ gold: 3, predicted: 0, recall: 0 });
  });

  it("scores flags against the majority gold circle of each placement's group", () => {
    const flagged = scoreGrouping({ workspace: flagWorkspace, result: flagProposal(["B1", "A2"]) });
    const missed = scoreGrouping({ workspace: flagWorkspace, result: flagProposal(["A2", "X2"]) });

    expect(flagged.flags).toMatchObject({
      placed: 7,
      flagged: 2,
      evaluated: 6,
      wrong: 2,
      flaggedEvaluated: 2,
      flaggedWrong: 1,
      precision: 0.5,
    });
    expect(flagged.flags.rate).toBeCloseTo(2 / 7);
    expect(flagged.flags.wrongUnflaggedRate).toBeCloseTo(1 / 6);
    expect(missed.flags).toMatchObject({ flagged: 1, flaggedWrong: 0, precision: 0 });
    expect(missed.flags.wrongUnflaggedRate).toBeCloseTo(2 / 6);
    expect(
      scoreGrouping({ workspace: flagWorkspace, result: flagProposal([]) }).flags,
    ).toMatchObject({ rate: 0, precision: 1 });
  });

  it("flags a missing General group and duplicated channels", () => {
    const score = scoreGrouping({
      workspace: handBuilt,
      result: {
        groups: [
          {
            name: "Everything",
            emoji: "💬",
            channelIds: ["C1", "C2", "C2", "C3"],
            reason: "",
            isGeneral: false,
          },
        ],
        folds: [],
        skipped: [],
        reviewChannelIds: [],
      },
    });

    expect(score.coverage).toMatchObject({
      everyChannelOnce: false,
      missing: 5,
      duplicated: 1,
      generalConsistent: false,
    });
    expect(score.pairwise.precision).toBeCloseTo(1 / 3);
    expect(score.pairwise.recall).toBe(1);
  });
});

describe("summarizeGroupingScores", () => {
  it("averages scores across workspaces", () => {
    const workspace = generateWorkspace({ seed: 4, channelCount: 120 });
    const perfect = scoreGrouping({ workspace, result: perfectProposal(workspace) });
    const empty = scoreGrouping({
      workspace,
      result: { groups: [], folds: [], skipped: [], reviewChannelIds: [] },
    });
    const summary = summarizeGroupingScores([perfect, empty]);

    expect(summary.workspaces).toBe(2);
    expect(summary.pairwiseF1).toBe(0.5);
    expect(summary.everyChannelOnceRate).toBe(0.5);
    expect(summary.inactiveRecall).toBe(0.5);
    expect(summary.placementCoverage).toBe(0.5);
    expect(summarizeGroupingScores([]).pairwiseF1).toBe(0);
  });
});
