import type {
  ActivitySignal,
  ChannelFeatures,
  ChannelKind,
  ChannelRole,
  DraftCircle,
  GroupingSkipReason,
  PlacementOutcome,
} from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, FastCheck, Option, Order } from "effect";
import { assembleProposal } from "./assemble.ts";
import { DEFAULT_GROUPING_THRESHOLDS, GROUPING_NEIGHBORS } from "./constants.ts";
import { fuseGraph } from "./graph.ts";
import { tokenizeChannelName } from "./tokens.ts";

const EVIDENCE_SKIPS: ReadonlyArray<GroupingSkipReason> = [
  "archived",
  "empty",
  "botFeed",
  "inactive",
];

const CROWD = [
  ...["U1", "U2", "U3", "U4", "U5", "U6"],
  ...Array.makeBy(15, (index) => `P${index}`),
];

const NAMES = [
  "platform",
  "platform-api",
  "sales",
  "help-sales",
  "incident-db",
  "eng-web",
  "random",
  "launch-mobile",
];

const CATEGORIES = [
  "Engineering",
  "🛠️ ENGINEERING",
  "Sales",
  "Text Channels",
  "📢 Announcements",
  "Voice Channels",
  "━━━━",
];

const keyArbitrary = FastCheck.option(FastCheck.constantFrom("a", "b", "c", "d", "unknown"), {
  nil: undefined,
});

const confidenceArbitrary = FastCheck.constantFrom(0.2, 0.6, 0.9);

const specArbitrary = FastCheck.record({
  role: FastCheck.constantFrom<ChannelRole>("general", "graph", "graph", "graph", "fold", "skip"),
  name: FastCheck.constantFrom(...NAMES),
  categoryName: FastCheck.option(FastCheck.constantFrom(...CATEGORIES), { nil: null }),
  humans: FastCheck.oneof(
    FastCheck.uniqueArray(FastCheck.constantFrom("U1", "U2", "U3", "U4", "U5"), { maxLength: 5 }),
    FastCheck.constant(CROWD),
  ),
  skipReason: FastCheck.constantFrom(...EVIDENCE_SKIPS),
  archivedFold: FastCheck.boolean(),
  token: FastCheck.option(FastCheck.constantFrom("incident", "launch"), { nil: undefined }),
  activitySignal: FastCheck.constantFrom<ActivitySignal>("active", "inactive", "unknown"),
  newestMessageAtMs: FastCheck.option(FastCheck.nat(1000), { nil: null }),
  seed: keyArbitrary,
  outcome: FastCheck.option(FastCheck.constantFrom<PlacementOutcome>("accept", "escalate"), {
    nil: undefined,
  }),
  placementKey: keyArbitrary,
  answer: FastCheck.option(
    FastCheck.record({
      circleKey: keyArbitrary,
      circleConfidence: confidenceArbitrary,
      kind: FastCheck.constantFrom<ChannelKind>("team", "project", "feed", "social"),
      kindConfidence: confidenceArbitrary,
      important: FastCheck.constantFrom(0.1, 0.5, 0.9),
    }),
    { nil: undefined },
  ),
});

type Spec = typeof specArbitrary extends FastCheck.Arbitrary<infer Generated> ? Generated : never;

const scenarioArbitrary = FastCheck.record({
  specs: FastCheck.array(specArbitrary, { maxLength: 16 }),
  edges: FastCheck.array(
    FastCheck.record({
      source: FastCheck.nat(15),
      target: FastCheck.nat(15),
      weight: FastCheck.double({ min: 0, max: 1, noNaN: true }),
    }),
    { maxLength: 30 },
  ),
  general: FastCheck.option(FastCheck.nat(16), { nil: undefined }),
  circleKeys: FastCheck.uniqueArray(FastCheck.constantFrom("a", "b", "c", "d"), { maxLength: 4 }),
  maxGroups: FastCheck.integer({ min: 1, max: 4 }),
  maxFolds: FastCheck.nat(4),
  people: FastCheck.integer({ min: 1, max: 40 }),
});

const feature = (spec: Spec, index: number): ChannelFeatures => ({
  index,
  channel: {
    sourceChannelId: `C${index}`,
    name: spec.name,
    topic: "",
    purpose: "",
    memberCount: spec.humans.length,
    activeDaysInWindow: null,
    isArchived:
      (spec.role === "skip" && spec.skipReason === "archived") ||
      (spec.role === "fold" && spec.archivedFold),
    isPrivate: false,
    isGeneral: spec.role === "general",
    memberSourceIds: spec.humans,
    sourceCreatedAtMs: null,
    newestMessageAtMs: spec.newestMessageAtMs,
    recentMessageCount: null,
    sampledMessageCount: null,
    botMessageCount: null,
    humanAuthorCount: null,
    botNames: [],
    activityCoveredSinceMs: null,
    membersUnknown: false,
    kind: "text",
    categoryName: spec.categoryName,
  },
  ...tokenizeChannelName(spec.name),
  humanMembers: spec.humans,
  role: spec.role,
  skipReason: Option.liftPredicate(spec.skipReason, () => spec.role === "skip"),
  ephemeralToken: Option.fromNullable(spec.token),
  live: false,
  activitySignal: spec.activitySignal,
});

const circle = (key: string): DraftCircle => ({
  key,
  name: `Circle ${key}`,
  emoji: "🚀",
  description: `About ${key}`,
  kind: "team",
  communityIds: [],
});

const categoryGraph = (features: ReadonlyArray<ChannelFeatures>) => {
  const none = Array.map(features, () => []);

  return fuseGraph({ features, text: none, social: none, k: GROUPING_NEIGHBORS });
};

const sorted = (values: ReadonlyArray<string>) => Array.sort(values, Order.string);

const overflowFoldOutcome = ({ role, channel, activitySignal }: ChannelFeatures) => {
  if (role !== "fold" && role !== "graph") return "never folds";
  if (channel.isArchived) return "archived";

  return activitySignal === "inactive" ? "inactive" : "stays in its circle";
};

describe("assembleProposal placement invariant", () => {
  it.prop(
    "places every channel exactly once, skips only on evidence and stays within the caps",
    [scenarioArbitrary],
    ([{ specs, edges, general, circleKeys, maxGroups, maxFolds, people }]) => {
      const features = Array.map(specs, feature);
      const result = assembleProposal({
        featureSet: {
          providerLabel: "Slack",
          features,
          general: Option.fromNullable(general),
          humanPeopleCount: people,
        },
        graph: {
          nodes: Array.filterMap(features, (entry) =>
            Option.liftPredicate(entry.index, () => entry.role === "graph"),
          ),
          edges: [...edges, ...categoryGraph(features).edges],
        },
        circles: Array.map(circleKeys, circle),
        seeds: new Map(
          Array.filterMap(specs, (spec, index) =>
            Option.map(Option.fromNullable(spec.seed), (key) => [index, key] as const),
          ),
        ),
        placements: Array.filterMap(specs, (spec, index) =>
          Option.map(Option.fromNullable(spec.outcome), (outcome) => ({
            index,
            circleKey: Option.fromNullable(spec.placementKey),
            top1: 0.6,
            top2: 0.2,
            outcome,
          })),
        ),
        escalations: new Map(
          Array.filterMap(specs, (spec, index) =>
            Option.map(Option.fromNullable(spec.answer), (fields) => [
              `C${index}`,
              {
                ...fields,
                sourceChannelId: `C${index}`,
                circleKey: Option.fromNullable(fields.circleKey),
              },
            ]),
          ),
        ),
        caps: { maxGroups, maxFolds },
        thresholds: DEFAULT_GROUPING_THRESHOLDS,
      });
      const channelIds = Array.map(specs, (_, index) => `C${index}`);
      const generalIndex = Option.filter(
        Option.fromNullable(general),
        (index) => index < specs.length,
      );
      const grouped = Array.flatMap(result.groups, (group) => group.channelIds);
      const folded = Array.map(result.folds, (fold) => fold.channelId);
      const skipped = Array.map(result.skipped, (skip) => skip.channelId);
      const evidenceSkips = Array.filterMap(specs, (spec, index) =>
        Option.liftPredicate(
          `C${index}:${spec.skipReason}`,
          () => spec.role === "skip" && !Option.contains(generalIndex, index),
        ),
      );

      const [overflowSkips, roleSkips] = Array.partition(
        Array.map(result.skipped, (skip) => `${skip.channelId}:${skip.reason}`),
        (skip) => evidenceSkips.includes(skip),
      );
      const expectedOverflowSkips = Array.filterMap(features, (entry) =>
        Option.map(
          Array.findFirst(overflowSkips, (skip) =>
            skip.startsWith(`${entry.channel.sourceChannelId}:`),
          ),
          () => `${entry.channel.sourceChannelId}:${overflowFoldOutcome(entry)}`,
        ),
      );

      expect(sorted([...grouped, ...folded, ...skipped])).toEqual(sorted(channelIds));
      expect(sorted(roleSkips)).toEqual(sorted(evidenceSkips));
      expect(sorted(overflowSkips)).toEqual(sorted(expectedOverflowSkips));
      expect(overflowSkips.length === 0 || result.folds.length === maxFolds).toBe(true);
      expect(
        Array.every(
          Array.difference(channelIds, skipped),
          (id) => grouped.includes(id) || folded.includes(id),
        ),
      ).toBe(true);

      expect(Array.filter(result.groups, (group) => !group.isGeneral).length).toBeLessThanOrEqual(
        maxGroups,
      );
      expect(Array.filter(result.groups, (group) => group.isGeneral).length).toBeLessThanOrEqual(1);
      expect(result.folds.length).toBeLessThanOrEqual(maxFolds);
      expect(
        Array.every(
          result.folds,
          (fold) => fold.groupIndex >= 0 && fold.groupIndex < result.groups.length,
        ),
      ).toBe(true);
      expect(Array.every(result.groups, (group) => group.channelIds.length > 0)).toBe(true);

      expect(result.reviewChannelIds).toEqual(sorted(Array.dedupe(result.reviewChannelIds)));
      expect(
        Array.every(result.reviewChannelIds, (id) => grouped.includes(id) || folded.includes(id)),
      ).toBe(true);
      expect(result.stats.flagged).toBe(result.reviewChannelIds.length);
      expect(result.stats.skipped).toBe(result.skipped.length);
      expect(result.stats.folded).toBe(result.folds.length);
      expect(Array.every(result.probeChannelIds, (id) => channelIds.includes(id))).toBe(true);
      expect(Array.dedupe(result.probeChannelIds)).toEqual(result.probeChannelIds);

      const crowded = Array.filterMap(specs, (spec, index) =>
        Option.liftPredicate(`C${index}`, () => spec.humans.length > 5),
      );
      const circleWithCrowd = Array.some(
        result.groups,
        (group) => !group.isGeneral && Array.some(group.channelIds, (id) => crowded.includes(id)),
      );
      const hasGeneral = Array.some(result.groups, (group) => group.isGeneral);

      expect(hasGeneral && circleWithCrowd).toBe(false);
    },
  );
});
