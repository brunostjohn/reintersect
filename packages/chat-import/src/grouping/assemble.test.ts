import type { ChatImportProviderLabel } from "#types";
import type {
  ActivitySignal,
  ChannelFeatures,
  ChannelRole,
  DraftCircle,
  EscalationAnswer,
  GraphEdge,
  GroupingResult,
  GroupingSkipReason,
  Placement,
  PlacementOutcome,
} from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option, Order, pipe } from "effect";
import { DEFAULT_CIRCLE_EMOJI } from "#proposal/deterministic";
import { assembleProposal } from "./assemble.ts";
import { DEFAULT_GROUPING_THRESHOLDS, PROBE_BUDGET } from "./constants.ts";
import { tokenizeChannelName } from "./tokens.ts";

interface FeatureFields {
  readonly role?: ChannelRole;
  readonly name?: string;
  readonly archived?: boolean;
  readonly humans?: ReadonlyArray<string>;
  readonly skipReason?: GroupingSkipReason;
  readonly token?: string;
  readonly activitySignal?: ActivitySignal;
  readonly newestMessageAtMs?: number | null;
  readonly sourceCreatedAtMs?: number | null;
}

interface PlacementFields {
  readonly index: number;
  readonly outcome: PlacementOutcome;
  readonly key?: string;
}

interface Scenario {
  readonly features: ReadonlyArray<ChannelFeatures>;
  readonly general?: number;
  readonly circles?: ReadonlyArray<DraftCircle>;
  readonly seeds?: ReadonlyArray<readonly [number, string]>;
  readonly placements?: ReadonlyArray<Placement>;
  readonly answers?: ReadonlyArray<EscalationAnswer>;
  readonly edges?: ReadonlyArray<GraphEdge>;
  readonly maxGroups?: number;
  readonly maxFolds?: number;
  readonly people?: number;
  readonly providerLabel?: ChatImportProviderLabel;
}

const feature = (index: number, fields: FeatureFields = {}): ChannelFeatures => {
  const names = Option.match(Option.fromNullable(fields.name), {
    onNone: () => ({ prefix: Option.none<string>(), tokens: [] }),
    onSome: tokenizeChannelName,
  });

  return {
    index,
    channel: {
      sourceChannelId: `C${index}`,
      name: fields.name ?? `channel-${index}`,
      topic: "",
      purpose: "",
      memberCount: fields.humans?.length ?? 0,
      activeDaysInWindow: 3,
      isArchived: fields.archived ?? false,
      isPrivate: false,
      isGeneral: fields.role === "general",
      memberSourceIds: fields.humans ?? [],
      sourceCreatedAtMs: fields.sourceCreatedAtMs ?? null,
      newestMessageAtMs: fields.newestMessageAtMs ?? null,
      recentMessageCount: null,
      sampledMessageCount: null,
      botMessageCount: null,
      humanAuthorCount: null,
      botNames: [],
      activityCoveredSinceMs: null,
      membersUnknown: false,
      kind: "text",
      categoryName: null,
    },
    ...names,
    humanMembers: fields.humans ?? [],
    role: fields.role ?? "graph",
    skipReason: Option.fromNullable(fields.skipReason),
    ephemeralToken: Option.fromNullable(fields.token),
    live: false,
    activitySignal: fields.activitySignal ?? "active",
  };
};

const circle = (key: string): DraftCircle => ({
  key,
  name: `Circle ${key}`,
  emoji: "🚀",
  description: `About ${key}`,
  kind: "team",
  communityIds: [],
});

const placement = ({ index, outcome, key }: PlacementFields): Placement => ({
  index,
  circleKey: Option.fromNullable(key),
  top1: 0.9,
  top2: 0.1,
  outcome,
});

const answer = (
  index: number,
  fields: Partial<Omit<EscalationAnswer, "sourceChannelId">>,
): EscalationAnswer => ({
  sourceChannelId: `C${index}`,
  circleKey: Option.none(),
  circleConfidence: 0,
  kind: "team",
  kindConfidence: 0,
  important: 0,
  ...fields,
});

const assemble = (scenario: Scenario) =>
  assembleProposal({
    featureSet: {
      providerLabel: scenario.providerLabel ?? "Slack",
      features: scenario.features,
      general: Option.fromNullable(scenario.general),
      humanPeopleCount: scenario.people ?? 10,
    },
    graph: {
      nodes: Array.filterMap(scenario.features, (entry) =>
        Option.liftPredicate(entry.index, () => entry.role === "graph"),
      ),
      edges: scenario.edges ?? [],
    },
    circles: scenario.circles ?? [],
    seeds: new Map(scenario.seeds ?? []),
    placements: scenario.placements ?? [],
    escalations: new Map(
      Array.map(scenario.answers ?? [], (entry) => [entry.sourceChannelId, entry] as const),
    ),
    caps: { maxGroups: scenario.maxGroups ?? 50, maxFolds: scenario.maxFolds ?? 50 },
    thresholds: DEFAULT_GROUPING_THRESHOLDS,
  });

const outcomeOf = (result: GroupingResult, channelId: string) =>
  pipe(
    Array.findFirst(result.groups, (group) => group.channelIds.includes(channelId)),
    Option.map((group) => `group:${group.name}`),
    Option.orElse(() =>
      Option.map(
        Array.findFirst(result.folds, (fold) => fold.channelId === channelId),
        (fold) => `fold:${result.groups[fold.groupIndex]?.name}`,
      ),
    ),
    Option.orElse(() =>
      Option.map(
        Array.findFirst(result.skipped, (skip) => skip.channelId === channelId),
        (skip) => `skip:${skip.reason}`,
      ),
    ),
    Option.getOrElse(() => "missing"),
  );

const flagged = (result: GroupingResult, channelId: string) =>
  result.reviewChannelIds.includes(channelId);

const CIRCLES = [circle("a"), circle("b"), circle("c"), circle("d")];

const crowd = (size: number) => Array.makeBy(size, (index) => `P${index}`);

const TEAM_HUMANS = ["U1", "U2", "U3", "U4", "U5", "U6"];

describe("assembleProposal channel rules", () => {
  it("puts the general channel first and circles after it", () => {
    const result = assemble({
      features: [feature(0, { role: "general" }), feature(1, { humans: ["U1"] })],
      general: 0,
      circles: [circle("a")],
      seeds: [[1, "a"]],
    });

    expect(result.groups).toEqual([
      {
        name: "General",
        emoji: DEFAULT_CIRCLE_EMOJI,
        channelIds: ["C0"],
        reason: "Your Slack general channel",
        isGeneral: true,
      },
      { name: "Circle a", emoji: "🚀", channelIds: ["C1"], reason: "About a", isGeneral: false },
    ]);
    expect(result.reviewChannelIds).toEqual([]);
  });

  it("names the provider in the General reason", () => {
    const result = assemble({
      features: [feature(0, { role: "general" })],
      general: 0,
      providerLabel: "Discord",
    });

    expect(result.groups[0]?.reason).toBe("Your Discord general channel");
  });

  it("skips skip-role channels with their evidence reason", () => {
    const result = assemble({
      features: [
        feature(0, { role: "skip", skipReason: "archived" }),
        feature(1, { role: "skip", skipReason: "inactive" }),
        feature(2, { role: "skip", skipReason: "botFeed" }),
        feature(3, { role: "skip", skipReason: "empty" }),
      ],
    });

    expect(result.skipped).toEqual([
      { channelId: "C0", reason: "archived" },
      { channelId: "C1", reason: "inactive" },
      { channelId: "C2", reason: "botFeed" },
      { channelId: "C3", reason: "empty" },
    ]);
  });

  it("treats a skip role without a reason as a defect", () => {
    expect(() => assemble({ features: [feature(0, { role: "skip" })] })).toThrow();
  });

  it("anchors seeds and confident accepts and flags every other placement", () => {
    const features = Array.makeBy(6, (index) => feature(index));
    const result = assemble({
      features,
      circles: [circle("a"), circle("b")],
      seeds: [[0, "a"]],
      placements: [
        placement({ index: 0, outcome: "accept", key: "b" }),
        placement({ index: 1, outcome: "accept", key: "b" }),
        placement({ index: 2, outcome: "escalate", key: "a" }),
        placement({ index: 3, outcome: "accept" }),
        placement({ index: 5, outcome: "accept", key: "unknown" }),
      ],
    });

    expect(
      Array.map(features, ({ channel }) => outcomeOf(result, channel.sourceChannelId)),
    ).toEqual(Array.makeBy(6, (index) => (index === 1 ? "group:Circle b" : "group:Circle a")));
    expect(result.reviewChannelIds).toEqual(["C2", "C3", "C4", "C5"]);
    expect(result.skipped).toEqual([]);
  });

  it.each<
    [string, Option.Option<Partial<Omit<EscalationAnswer, "sourceChannelId">>>, string, boolean]
  >([
    ["no answer", Option.none(), "group:Circle b", true],
    [
      "a confident feed",
      Option.some({ kind: "feed", kindConfidence: 0.9 }),
      "group:Circle b",
      true,
    ],
    [
      "an unsure feed with a confident circle",
      Option.some({
        kind: "feed",
        kindConfidence: 0.3,
        circleKey: Option.some("a"),
        circleConfidence: 0.9,
      }),
      "group:Circle a",
      false,
    ],
    [
      "a project with a confident circle",
      Option.some({ kind: "project", circleKey: Option.some("a"), circleConfidence: 0.6 }),
      "fold:Circle a",
      false,
    ],
    [
      "a project with an unsure circle",
      Option.some({ kind: "project", circleKey: Option.some("a"), circleConfidence: 0.3 }),
      "group:Circle a",
      true,
    ],
    [
      "a team with a confident circle",
      Option.some({ kind: "team", circleKey: Option.some("a"), circleConfidence: 0.9 }),
      "group:Circle a",
      false,
    ],
    [
      "a team with an unsure circle",
      Option.some({ kind: "team", circleKey: Option.some("a"), circleConfidence: 0.59 }),
      "group:Circle a",
      true,
    ],
    [
      "a team with an unknown circle",
      Option.some({ kind: "team", circleKey: Option.some("zz"), circleConfidence: 0.9 }),
      "group:Circle b",
      true,
    ],
  ])("resolves an escalation with %s", (_, fields, expected, isFlagged) => {
    const result = assemble({
      features: [feature(0), feature(1), feature(2), feature(3)],
      circles: [circle("a"), circle("b")],
      seeds: [
        [0, "a"],
        [2, "b"],
        [3, "b"],
      ],
      placements: [placement({ index: 1, outcome: "escalate" })],
      answers: Option.toArray(Option.map(fields, (value) => answer(1, value))),
    });

    expect(outcomeOf(result, "C1")).toBe(expected);
    expect(flagged(result, "C1")).toBe(isFlagged);
  });

  it("places an escalated channel in its propagated circle before any best fit", () => {
    const result = assemble({
      features: [feature(0), feature(1), feature(2), feature(3)],
      circles: [circle("a"), circle("b")],
      seeds: [
        [0, "a"],
        [2, "b"],
        [3, "b"],
      ],
      placements: [placement({ index: 1, outcome: "escalate", key: "a" })],
    });

    expect(outcomeOf(result, "C1")).toBe("group:Circle a");
    expect(result.reviewChannelIds).toEqual(["C1"]);
  });

  it("best fits an unplaced channel by graph affinity, then name, then size", () => {
    const result = assemble({
      features: [
        feature(0, { name: "platform-api" }),
        feature(1, { name: "sales" }),
        feature(2, { name: "sales-deals" }),
        feature(3, { name: "random" }),
        feature(4, { name: "platform-oncall" }),
        feature(5, { name: "lunch" }),
      ],
      circles: [circle("a"), circle("b")],
      seeds: [
        [0, "a"],
        [1, "b"],
        [2, "b"],
      ],
      edges: [{ source: 3, target: 0, weight: 0.2 }],
    });

    expect(Array.map(["C3", "C4", "C5"], (id) => outcomeOf(result, id))).toEqual([
      "group:Circle a",
      "group:Circle a",
      "group:Circle b",
    ]);
    expect(result.reviewChannelIds).toEqual(["C3", "C4", "C5"]);
  });

  it("joins a second Slack general channel to General", () => {
    const result = assemble({
      features: [feature(0, { role: "general" }), feature(1, { role: "general" })],
      general: 0,
    });

    expect(result.groups).toEqual([
      {
        name: "General",
        emoji: DEFAULT_CIRCLE_EMOJI,
        channelIds: ["C0", "C1"],
        reason: "Your Slack general channel and the channels most of the company is in",
        isGeneral: true,
      },
    ]);
    expect(result.reviewChannelIds).toEqual([]);
  });

  it.each<[string, ReadonlyArray<readonly [number, string]>, ReadonlyArray<string>, string]>([
    [
      "the circle sharing most of its humans",
      [
        [0, "a"],
        [1, "b"],
      ],
      ["U1", "U2", "U3"],
      "fold:Circle a",
    ],
    [
      "the larger circle on a tie",
      [
        [0, "a"],
        [1, "b"],
        [2, "b"],
      ],
      ["U1", "U2"],
      "fold:Circle b",
    ],
    [
      "General when nothing overlaps",
      [
        [0, "a"],
        [1, "b"],
      ],
      ["U9"],
      "fold:General",
    ],
  ])("folds a fold-role channel into %s", (_, seeds, humans, expected) => {
    const result = assemble({
      features: [
        feature(0, { humans: ["U1", "U3"] }),
        feature(1, { humans: ["U2"] }),
        feature(2, { humans: ["U4"] }),
        feature(3, { role: "fold", humans }),
        feature(4, { role: "general" }),
      ],
      general: 4,
      circles: [circle("a"), circle("b")],
      seeds,
    });

    expect(outcomeOf(result, "C3")).toBe(expected);
  });

  it("folds a fold-role channel into the earlier circle on a full tie", () => {
    const result = assemble({
      features: [
        feature(0, { humans: ["U1"] }),
        feature(1, { humans: ["U2"] }),
        feature(2, { role: "fold", humans: ["U1", "U2"] }),
        feature(3, { role: "general" }),
      ],
      general: 3,
      circles: [circle("a"), circle("b")],
      seeds: [
        [0, "a"],
        [1, "b"],
      ],
    });

    expect(outcomeOf(result, "C2")).toBe("fold:Circle a");
  });

  it("folds into the circle its members work in over one that holds everyone", () => {
    const everyone = ["U1", "U2", "U3", "U4", "U5", "U6", "U7", "U8"];
    const result = assemble({
      features: [
        feature(0, { humans: everyone }),
        feature(1, { humans: everyone }),
        feature(2, { humans: everyone }),
        feature(3, { humans: ["U1", "U2", "U3"] }),
        feature(4, { role: "fold", humans: ["U1", "U2"] }),
      ],
      circles: [circle("company"), circle("team")],
      seeds: [
        [0, "company"],
        [1, "company"],
        [2, "company"],
        [3, "team"],
      ],
    });

    expect(outcomeOf(result, "C4")).toBe("fold:Circle team");
  });

  it("lets a fold's name tip it towards the circle named like it", () => {
    const result = assemble({
      features: [
        feature(0, { name: "payments", humans: ["U1", "U2"] }),
        feature(1, { name: "payments-help", humans: ["U1", "U3"] }),
        feature(2, { name: "growth", humans: ["U1", "U2", "U4"] }),
        feature(3, { name: "growth-help", humans: ["U1", "U2", "U5"] }),
        feature(4, { role: "fold", name: "inc-payments-outage", humans: ["U1", "U2"] }),
        feature(5, { role: "fold", name: "inc-zephyr-outage", humans: ["U1", "U2"] }),
      ],
      circles: [circle("payments"), circle("growth")],
      seeds: [
        [0, "payments"],
        [1, "payments"],
        [2, "growth"],
        [3, "growth"],
      ],
    });

    expect(outcomeOf(result, "C4")).toBe("fold:Circle payments");
    expect(outcomeOf(result, "C5")).toBe("fold:Circle growth");
  });

  it("folds a fold without overlap into its best-fit circle when there is no General", () => {
    const result = assemble({
      features: [
        feature(0, { humans: ["U1"] }),
        feature(1, { humans: ["U3"], name: "launch-api" }),
        feature(2, { humans: ["U4"] }),
        feature(3, { role: "fold", humans: ["U2"], name: "launch-web" }),
      ],
      circles: [circle("a"), circle("b")],
      seeds: [
        [0, "a"],
        [1, "b"],
        [2, "a"],
      ],
    });

    expect(result.folds).toEqual([
      { channelId: "C3", groupIndex: 1, reason: "Short-lived channel" },
    ]);
    expect(result.skipped).toEqual([]);
    expect(result.reviewChannelIds).toEqual([]);
  });

  it("drops empty circles and remaps fold group indices", () => {
    const result = assemble({
      features: [
        feature(0, { role: "general" }),
        feature(1, { humans: ["U1"] }),
        feature(2, { humans: ["U2"] }),
        feature(3, { role: "fold", humans: ["U2"], token: "incident" }),
        feature(4),
      ],
      general: 0,
      circles: [circle("a"), circle("b"), circle("c")],
      seeds: [
        [1, "a"],
        [2, "c"],
      ],
      placements: [placement({ index: 4, outcome: "escalate" })],
      answers: [answer(4, { kind: "project", circleKey: Option.some("b"), circleConfidence: 0.9 })],
    });

    expect(Array.map(result.groups, (group) => group.name)).toEqual([
      "General",
      "Circle a",
      "Circle c",
    ]);
    expect(result.folds).toEqual([
      { channelId: "C3", groupIndex: 2, reason: "Short-lived incident channel" },
      { channelId: "C4", groupIndex: 0, reason: "Short-lived channel" },
    ]);
  });
});

describe("assembleProposal uncertain placements", () => {
  it("flags seeds and folds whose people or text ties belong to another circle", () => {
    const team = ["U1", "U2", "U3", "U4"];
    const others = ["V1", "V2", "V3", "V4"];
    const result = assemble({
      features: [
        ...Array.makeBy(4, (index) => feature(index, { humans: team })),
        feature(4, { humans: ["U1", "X1", "X2", "X3", "X4"] }),
        ...Array.makeBy(3, (index) => feature(index + 5, { humans: others })),
        feature(8),
        feature(9, { role: "fold", name: "launch-zephyr", humans: ["U1", "X5", "X6", "X7", "X8"] }),
        feature(10, { role: "fold", name: "launch-atlas", humans: ["U1", "U2", "X9"] }),
      ],
      circles: [circle("a"), circle("b")],
      seeds: [
        ...Array.makeBy(5, (index) => [index, "a"] as const),
        ...Array.makeBy(4, (index) => [index + 5, "b"] as const),
      ],
      edges: [
        { source: 0, target: 1, weight: 0.9 },
        { source: 5, target: 8, weight: 0.2 },
        { source: 0, target: 8, weight: 0.5 },
      ],
    });

    expect(outcomeOf(result, "C4")).toBe("group:Circle a");
    expect(outcomeOf(result, "C8")).toBe("group:Circle b");
    expect(outcomeOf(result, "C9")).toBe("fold:Circle a");
    expect(outcomeOf(result, "C10")).toBe("fold:Circle a");
    expect(result.reviewChannelIds).toEqual(["C4", "C8", "C9"]);
    expect(result.stats.flagged).toBe(3);
  });
});

describe("assembleProposal former quiet paths", () => {
  const unplaced = (fields: Partial<Scenario>): Scenario => ({
    features: [feature(0, { humans: ["U1"] }), feature(1, { humans: ["U2", "U3"] })],
    circles: [circle("a")],
    seeds: [[0, "a"]],
    ...fields,
  });

  it.each<[string, Scenario]>([
    [
      "a weak propagation",
      unplaced({ placements: [placement({ index: 1, outcome: "escalate" })] }),
    ],
    [
      "an escalation answered without a circle",
      unplaced({
        placements: [placement({ index: 1, outcome: "escalate" })],
        answers: [answer(1, { circleConfidence: 0.9 })],
      }),
    ],
    [
      "an unsure escalation",
      unplaced({
        placements: [placement({ index: 1, outcome: "escalate" })],
        answers: [answer(1, { circleKey: Option.some("zz"), circleConfidence: 0.2 })],
      }),
    ],
    [
      "an unknown circle key",
      unplaced({ placements: [placement({ index: 1, outcome: "accept", key: "zz" })] }),
    ],
    ["a channel with no placement", unplaced({})],
    [
      "a circle over the cap",
      unplaced({
        circles: [circle("b"), circle("a")],
        seeds: [
          [0, "b"],
          [1, "a"],
        ],
        maxGroups: 1,
      }),
    ],
  ])("places and flags %s", (_, scenario) => {
    const result = assemble(scenario);
    const movedOrPlaced = Array.filter(["C0", "C1"], (id) => flagged(result, id));

    expect(result.skipped).toEqual([]);
    expect(movedOrPlaced).toHaveLength(1);
    expect(Array.map(movedOrPlaced, (id) => outcomeOf(result, id).startsWith("group:"))).toEqual([
      true,
    ]);
  });
});

describe("assembleProposal workspaces without General or circles", () => {
  it("places everything in circles when there is no General", () => {
    const result = assemble({
      features: [
        feature(0, { humans: ["U1"] }),
        feature(1),
        feature(2, { role: "fold", humans: ["U9"] }),
        feature(3, { role: "general" }),
      ],
      circles: [circle("a")],
      seeds: [[0, "a"]],
    });

    expect(result.groups).toEqual([
      {
        name: "Circle a",
        emoji: "🚀",
        channelIds: ["C0", "C1", "C3"],
        reason: "About a",
        isGeneral: false,
      },
    ]);
    expect(result.folds).toEqual([
      { channelId: "C2", groupIndex: 0, reason: "Short-lived channel" },
    ]);
    expect(result.reviewChannelIds).toEqual(["C1", "C3"]);
  });

  it("sends every channel to General when there are no circles", () => {
    const result = assemble({
      features: [feature(0, { role: "general" }), feature(1), feature(2, { role: "fold" })],
      general: 0,
    });

    expect(Array.map(["C1", "C2"], (id) => outcomeOf(result, id))).toEqual([
      "group:General",
      "fold:General",
    ]);
    expect(result.reviewChannelIds).toEqual(["C1"]);
  });

  it("gives channels their own circles when there is neither", () => {
    const result = assemble({
      features: [
        feature(0, { name: "design" }),
        feature(1, { name: "ops" }),
        feature(2, { role: "fold", name: "incident-db" }),
      ],
    });

    expect(Array.map(result.groups, (group) => group.name)).toEqual(["design", "ops"]);
    expect(result.folds).toEqual([
      { channelId: "C2", groupIndex: 0, reason: "Short-lived channel" },
    ]);
    expect(result.reviewChannelIds).toEqual(["C0", "C1"]);
  });

  it("turns folds into their own circles when nothing else exists", () => {
    const result = assemble({
      features: [
        feature(0, { role: "fold", name: "incident-db" }),
        feature(1, { role: "fold", name: "incident-api" }),
        feature(2, { role: "skip", skipReason: "archived" }),
      ],
      maxGroups: 1,
    });

    expect(result.groups).toEqual([
      {
        name: "incident-api",
        emoji: DEFAULT_CIRCLE_EMOJI,
        channelIds: ["C1", "C0"],
        reason: "Built around #incident-api",
        isGeneral: false,
      },
    ]);
    expect(result.folds).toEqual([]);
    expect(result.reviewChannelIds).toEqual(["C0", "C1"]);
    expect(result.stats.mergedForCap).toBe(1);
  });
});

describe("assembleProposal company-wide channels", () => {
  it("moves channels most of the company is in into General", () => {
    const result = assemble({
      features: [
        feature(0, { role: "general" }),
        feature(1, { humans: crowd(20) }),
        feature(2, { humans: crowd(18) }),
        feature(3, { humans: ["P0", "P1"] }),
        feature(4, { humans: crowd(20) }),
      ],
      general: 0,
      circles: [circle("a")],
      seeds: [
        [1, "a"],
        [3, "a"],
      ],
      placements: [
        placement({ index: 2, outcome: "escalate" }),
        placement({ index: 4, outcome: "escalate" }),
      ],
      answers: [answer(4, { kind: "feed", kindConfidence: 0.9 })],
      people: 40,
    });

    expect(result.groups).toEqual([
      {
        name: "General",
        emoji: DEFAULT_CIRCLE_EMOJI,
        channelIds: ["C0", "C1", "C2", "C4"],
        reason: "Your Slack general channel and the channels most of the company is in",
        isGeneral: true,
      },
      { name: "Circle a", emoji: "🚀", channelIds: ["C3"], reason: "About a", isGeneral: false },
    ]);
    expect(result.reviewChannelIds).toEqual(["C3"]);
  });

  it.each<[string, { readonly general: boolean; readonly people: number; readonly size: number }]>([
    ["the workspace has no General", { general: false, people: 40, size: 20 }],
    ["it is too small to span teams", { general: true, people: 10, size: 8 }],
    ["it holds no more than the company-wide share", { general: true, people: 50, size: 20 }],
  ])("keeps a large channel in its circle when %s", (_, { general, people, size }) => {
    const result = assemble({
      features: [feature(0, { humans: crowd(size) }), feature(1, { role: "general" })],
      general: general ? 1 : undefined,
      circles: [circle("a")],
      seeds: [[0, "a"]],
      people,
    });

    expect(outcomeOf(result, "C0")).toBe("group:Circle a");
  });

  it.each<[string, ReadonlyArray<string>, string]>([
    ["General when it reaches every team", [...TEAM_HUMANS, ...crowd(14)], "group:General"],
    ["its circle when it misses another team", crowd(20), "group:Circle a"],
  ])("moves a channel most people are in into %s", (_, humans, expected) => {
    const result = assemble({
      features: [
        feature(0, { humans }),
        feature(1, { humans: ["U1", "U2", "U3"] }),
        feature(2, { humans: ["U4", "U5", "U6"] }),
        feature(3, { humans: ["P0", "P1", "P2"] }),
        feature(4, { role: "general" }),
      ],
      general: 4,
      circles: [circle("a"), circle("b")],
      seeds: [
        [0, "a"],
        [1, "b"],
        [2, "b"],
        [3, "a"],
      ],
      people: 40,
    });

    expect(outcomeOf(result, "C0")).toBe(expected);
  });

  it.each<[string, number, number, string]>([
    ["General when it spans teams", 40, 20, "fold:General"],
    ["its circle in a small workspace", 10, 8, "fold:Circle a"],
  ])("folds a fold most people are in into %s", (_, people, size, expected) => {
    const result = assemble({
      features: [
        feature(0, { humans: ["P0", "P1"] }),
        feature(1, { role: "fold", humans: crowd(size) }),
        feature(2, { role: "general" }),
      ],
      general: 2,
      circles: [circle("a")],
      seeds: [[0, "a"]],
      people,
    });

    expect(outcomeOf(result, "C1")).toBe(expected);
  });
});

describe("assembleProposal circles vacated by company-wide channels", () => {
  it("flags the channels left in a circle whose seed joined General", () => {
    const result = assemble({
      features: [
        feature(0, { role: "general" }),
        feature(1, { humans: [...TEAM_HUMANS, ...crowd(14)] }),
        feature(2, { humans: ["U1", "U2", "U3"] }),
        feature(3, { humans: ["U1", "U2", "U3"] }),
        feature(4, { humans: ["U4", "U5", "U6"] }),
        feature(5, { humans: ["U4", "U5", "U6"] }),
      ],
      general: 0,
      circles: [circle("a"), circle("b")],
      seeds: [
        [1, "a"],
        [2, "a"],
        [3, "a"],
        [4, "b"],
        [5, "b"],
      ],
      people: 40,
    });

    expect(outcomeOf(result, "C1")).toBe("group:General");
    expect(outcomeOf(result, "C2")).toBe("group:Circle a");
    expect(result.reviewChannelIds).toEqual(["C2", "C3"]);
  });

  it.each<[string, number, number, boolean]>([
    ["leaves a circle unflagged when one of its eleven seeds joined General", 11, 1, false],
    ["flags what is left of a circle when three of its eleven seeds joined General", 11, 3, true],
    ["leaves a circle unflagged when one of its five seeds joined General", 5, 1, false],
    ["flags what is left of a circle when one of its four seeds joined General", 4, 1, true],
  ])("%s", (_, seedCount, leaving, vacated) => {
    const result = assemble({
      features: [
        feature(0, { role: "general" }),
        ...Array.makeBy(seedCount, (position) =>
          feature(position + 1, {
            humans: position < leaving ? [...TEAM_HUMANS, ...crowd(14)] : ["U1", "U2", "U3"],
          }),
        ),
        feature(seedCount + 1, { humans: ["U4", "U5", "U6"] }),
        feature(seedCount + 2, { humans: ["U4", "U5", "U6"] }),
      ],
      general: 0,
      circles: [circle("a"), circle("b")],
      seeds: [
        ...Array.makeBy(seedCount, (position) => [position + 1, "a"] as const),
        [seedCount + 1, "b"],
        [seedCount + 2, "b"],
      ],
      people: 40,
    });
    const [left, stayed] = Array.splitAt(
      Array.makeBy(seedCount, (position) => `C${position + 1}`),
      leaving,
    );

    expect(Array.map(left, (id) => outcomeOf(result, id))).toEqual(
      Array.map(left, () => "group:General"),
    );
    expect(Array.map(stayed, (id) => outcomeOf(result, id))).toEqual(
      Array.map(stayed, () => "group:Circle a"),
    );
    expect(result.reviewChannelIds).toEqual(vacated ? Array.sort(stayed, Order.string) : []);
  });
});

describe("assembleProposal caps", () => {
  const cappedGroups = (general: Option.Option<number>) =>
    assemble({
      features: [
        feature(0, { humans: ["U1"] }),
        feature(1, { humans: ["U1"] }),
        feature(2, { humans: ["U2", "U3"] }),
        feature(3, { humans: ["U4"] }),
        feature(4, { humans: ["U5", "U6"] }),
        feature(5, { role: "fold", humans: ["U4"] }),
        feature(6, { role: "general" }),
        feature(7),
      ],
      general: Option.getOrUndefined(general),
      circles: CIRCLES,
      seeds: [
        [0, "a"],
        [1, "a"],
        [2, "b"],
        [3, "c"],
        [4, "d"],
      ],
      placements: [placement({ index: 7, outcome: "escalate" })],
      answers: [answer(7, { kind: "project", circleKey: Option.some("c"), circleConfidence: 0.9 })],
      edges: [{ source: 3, target: 4, weight: 0.5 }],
      maxGroups: 2,
    });

  it("merges the smallest circles into their most similar circle instead of skipping", () => {
    const result = cappedGroups(Option.some(6));

    expect(Array.map(result.groups, (group) => [group.name, group.channelIds])).toEqual([
      ["General", ["C6"]],
      ["Circle a", ["C0", "C1", "C2"]],
      ["Circle d", ["C4", "C3"]],
    ]);
    expect(result.skipped).toEqual([]);
    expect(result.reviewChannelIds).toEqual(["C2", "C3"]);
    expect(result.stats.mergedForCap).toBe(2);
    expect(result.stats.flagged).toBe(2);
  });

  it("folds follow their target circle through a merge", () => {
    const result = cappedGroups(Option.some(6));

    expect(result.folds).toEqual([
      { channelId: "C5", groupIndex: 2, reason: "Short-lived channel" },
      { channelId: "C7", groupIndex: 2, reason: "Short-lived channel" },
    ]);
  });

  it("keeps folds of merged circles in a circle when there is no General", () => {
    const result = cappedGroups(Option.none());

    expect(Array.map(["C5", "C6", "C7"], (id) => outcomeOf(result, id))).toEqual([
      "fold:Circle d",
      "group:Circle a",
      "fold:Circle d",
    ]);
    expect(result.groups).toHaveLength(2);
  });

  it("turns the oldest folds over the fold cap into regular channels of their circle", () => {
    const result = assemble({
      features: [
        feature(0, { role: "general" }),
        feature(1, { role: "fold", newestMessageAtMs: 100 }),
        feature(2, { role: "fold", sourceCreatedAtMs: 300 }),
        feature(3, { role: "fold" }),
        feature(4, { role: "fold", newestMessageAtMs: 200, sourceCreatedAtMs: 900 }),
      ],
      general: 0,
      maxFolds: 2,
    });

    expect(Array.map(result.folds, (fold) => fold.channelId)).toEqual(["C2", "C4"]);
    expect(result.groups[0]?.channelIds).toEqual(["C0", "C1", "C3"]);
    expect(result.skipped).toEqual([]);
    expect(result.reviewChannelIds).toEqual([]);
  });

  it("skips archived and inactive folds over the fold cap and keeps live ones in their circle", () => {
    const visitors = ["U1", "X1", "X2", "X3", "X4"];
    const overflowFold = (index: number, fields: FeatureFields) =>
      feature(index, { role: "fold", humans: visitors, ...fields });
    const result = assemble({
      features: [
        feature(0, { role: "general" }),
        ...Array.makeBy(4, (position) =>
          feature(position + 1, { humans: ["U1", "U2", "U3", "U4"] }),
        ),
        overflowFold(5, { archived: true, newestMessageAtMs: 900 }),
        overflowFold(6, { archived: true, newestMessageAtMs: 600 }),
        overflowFold(7, { activitySignal: "inactive", newestMessageAtMs: 500 }),
        overflowFold(8, { activitySignal: "unknown", newestMessageAtMs: 400 }),
        overflowFold(9, { activitySignal: "active", newestMessageAtMs: 300 }),
        overflowFold(10, { archived: true, activitySignal: "inactive", newestMessageAtMs: 200 }),
      ],
      general: 0,
      circles: [circle("a")],
      seeds: Array.makeBy(4, (position) => [position + 1, "a"] as const),
      maxFolds: 1,
    });

    expect(result.folds).toEqual([
      { channelId: "C5", groupIndex: 1, reason: "Short-lived channel" },
    ]);
    expect(result.skipped).toEqual([
      { channelId: "C6", reason: "archived" },
      { channelId: "C7", reason: "inactive" },
      { channelId: "C10", reason: "archived" },
    ]);
    expect(Array.map(result.groups, (group) => group.channelIds)).toEqual([
      ["C0"],
      ["C1", "C2", "C3", "C4", "C8", "C9"],
    ]);
    expect(result.reviewChannelIds).toEqual(["C5", "C8", "C9"]);
    expect(result.stats).toMatchObject({ folded: 1, skipped: 3, inactive: 1, flagged: 3 });
  });
});

describe("assembleProposal probes and stats", () => {
  it("probes imported channels with unknown activity, most damaging mistakes first", () => {
    const unknown = { activitySignal: "unknown" as const };
    const result = assemble({
      features: [
        feature(0, { ...unknown, role: "general" }),
        feature(1, { ...unknown, humans: ["U1", "U2", "U3", "U4", "U5", "U6"] }),
        feature(2, { ...unknown, humans: ["U1", "U2"] }),
        feature(3, { ...unknown, humans: ["U2", "U3"] }),
        feature(4, { humans: ["U1"] }),
        feature(5, { ...unknown, humans: ["U1", "U2"] }),
        feature(6, { ...unknown, humans: ["U3"] }),
        feature(7, { ...unknown, name: "zeta", humans: ["P0", "P1", "P2"] }),
        feature(8, { ...unknown, name: "alpha", humans: ["P3", "P4", "P5"] }),
        feature(9, { ...unknown, role: "skip", skipReason: "inactive" }),
        feature(10, { ...unknown, humans: ["U9"] }),
        feature(11, { ...unknown, role: "fold", humans: ["U1"] }),
        feature(12, { ...unknown, role: "fold", archived: true }),
        feature(13, unknown),
        feature(14, { humans: ["U8"] }),
        feature(15, { ...unknown, humans: [...TEAM_HUMANS, ...crowd(20)] }),
      ],
      general: 0,
      circles: CIRCLES,
      seeds: [
        [1, "a"],
        [2, "b"],
        [3, "b"],
        [4, "c"],
        [5, "c"],
        [6, "c"],
        [7, "d"],
        [8, "d"],
        [15, "d"],
      ],
      placements: Array.map([10, 13, 14], (index) => placement({ index, outcome: "escalate" })),
      answers: [answer(10, { circleKey: Option.some("d"), circleConfidence: 0.9 })],
    });

    expect(outcomeOf(result, "C15")).toBe("group:General");
    expect(result.probeChannelIds).toEqual([
      "C1",
      "C2",
      "C3",
      "C13",
      "C10",
      "C6",
      "C5",
      "C8",
      "C7",
      "C15",
      "C11",
    ]);
  });

  it("caps probes at the probe budget", () => {
    const count = PROBE_BUDGET + 10;
    const result = assemble({
      features: Array.makeBy(count, (index) => feature(index, { activitySignal: "unknown" })),
      circles: [circle("a")],
      seeds: [[0, "a"]],
      placements: Array.makeBy(count, (index) => placement({ index, outcome: "escalate" })),
    });

    expect(result.probeChannelIds).toHaveLength(PROBE_BUDGET);
    expect(result.stats.probeQueued).toBe(PROBE_BUDGET);
  });

  it("counts circles, escalations, evidence skips, flags, folds and probes", () => {
    const result = assemble({
      features: [
        feature(0, { role: "general" }),
        feature(1, { humans: ["U1"] }),
        feature(2, { activitySignal: "unknown" }),
        feature(3),
        feature(4, { role: "fold" }),
        feature(5, { role: "skip", skipReason: "empty" }),
        feature(6, { role: "skip", skipReason: "inactive" }),
        feature(7, { role: "skip", skipReason: "botFeed" }),
      ],
      general: 0,
      circles: [circle("a")],
      seeds: [[1, "a"]],
      placements: [
        placement({ index: 2, outcome: "escalate" }),
        placement({ index: 3, outcome: "escalate" }),
      ],
      answers: [answer(2, { important: 0.5 }), answer(3, { kind: "feed", kindConfidence: 0.9 })],
    });

    expect(result.stats).toEqual({
      circles: 1,
      escalated: 2,
      inactive: 1,
      botFeeds: 1,
      flagged: 2,
      mergedForCap: 0,
      folded: 1,
      skipped: 3,
      probeQueued: 1,
    });
    expect(result.reviewChannelIds).toEqual(["C2", "C3"]);
  });
});
