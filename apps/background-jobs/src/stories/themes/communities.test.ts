import type { StoryUnitMeta } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Order } from "effect";
import {
  candidateClusters,
  chooseResolution,
  detectStoryCommunities,
  STORY_RESOLUTIONS,
  STORY_STABILITY_SEEDS,
  storyCommunitySizeCap,
  storyRoomSeed,
} from "./communities.ts";

const SEED = storyRoomSeed("workspace");

const nodeIds = (prefix: string, size: number) =>
  Array.makeBy(size, (index) => `${prefix}${String(index).padStart(2, "0")}`);

const clique = (prefix: string, size: number) => {
  const nodes = nodeIds(prefix, size);

  const edges = Array.flatMap(nodes, (source, position) =>
    Array.map(Array.drop(nodes, position + 1), (target) => ({ source, target, weight: 0.9 })),
  );

  return { nodes, edges };
};

const left = clique("a", 6);

const right = clique("b", 6);

const twoTeams = {
  nodes: [...left.nodes, ...right.nodes],
  edges: [...left.edges, ...right.edges, { source: "a00", target: "b00", weight: 0.4 }],
};

const ringNodes = nodeIds("r", 40);

const ring = {
  nodes: ringNodes,
  edges: Array.zipWith(
    ringNodes,
    Array.append(Array.drop(ringNodes, 1), Array.headNonEmpty(ringNodes)),
    (source, target) => ({ source, target, weight: 1 }),
  ),
};

describe("detectStoryCommunities", () => {
  it("splits two dense teams joined by one weak bridge", () => {
    const communities = detectStoryCommunities({
      ...twoTeams,
      resolution: 0.35,
      seed: SEED,
      maxCommunitySize: storyCommunitySizeCap(twoTeams.nodes.length),
    });

    expect(communities).toStrictEqual([left.nodes, right.nodes]);
  });

  it("returns the same partition for a seed regardless of input order", () => {
    const options = { resolution: 0.35, seed: storyRoomSeed("circle:c1"), maxCommunitySize: 12 };
    const first = detectStoryCommunities({ ...twoTeams, ...options });

    const reordered = detectStoryCommunities({
      nodes: Array.reverse(twoTeams.nodes),
      edges: Array.reverse(twoTeams.edges),
      ...options,
    });

    expect(reordered).toStrictEqual(first);
    expect(detectStoryCommunities({ ...twoTeams, ...options })).toStrictEqual(first);
  });

  it("keeps every community within the size cap", () => {
    const crowd = clique("u", 30);
    const maxCommunitySize = storyCommunitySizeCap(crowd.nodes.length);
    const uncapped = detectStoryCommunities({
      ...crowd,
      resolution: 0.35,
      seed: SEED,
      maxCommunitySize: 30,
    });
    const capped = detectStoryCommunities({
      ...crowd,
      resolution: 0.35,
      seed: SEED,
      maxCommunitySize,
    });

    expect(uncapped).toHaveLength(1);
    expect(maxCommunitySize).toBe(12);
    expect(capped.length).toBeGreaterThanOrEqual(3);
    expect(Array.every(capped, (community) => community.length <= maxCommunitySize)).toBe(true);
    expect(Array.sort(Array.flatten(capped), Order.string)).toStrictEqual(crowd.nodes);
  });

  it("returns no communities for an empty room", () => {
    expect(
      detectStoryCommunities({
        nodes: [],
        edges: [],
        resolution: 0.35,
        seed: SEED,
        maxCommunitySize: 12,
      }),
    ).toStrictEqual([]);
  });
});

describe("storyCommunitySizeCap", () => {
  it("is the larger of 12 and a quarter of the room", () => {
    expect(Array.map([1, 20, 48, 49, 100], storyCommunitySizeCap)).toStrictEqual([
      12, 12, 12, 13, 25,
    ]);
  });
});

describe("storyRoomSeed", () => {
  it("is stable for a room key and differs between rooms", () => {
    expect(storyRoomSeed("circle:c1")).toBe(storyRoomSeed("circle:c1"));
    expect(storyRoomSeed("circle:c1")).not.toBe(storyRoomSeed("workspace"));
  });
});

describe("chooseResolution", () => {
  const ladder = { candidates: STORY_RESOLUTIONS, seeds: STORY_STABILITY_SEEDS, seed: SEED };

  it("keeps the starting resolution when the seeds agree", () => {
    expect(chooseResolution({ ...twoTeams, ...ladder, start: 0.35 })).toStrictEqual({
      resolution: 0.35,
      stability: 1,
    });
  });

  it("steps down exactly once when the starting resolution is unstable", () => {
    const chosen = chooseResolution({ ...ring, ...ladder, start: 0.35 });

    expect(chosen.resolution).toBe(0.3);
    expect(chosen.stability).toBeLessThan(0.8);
  });

  it("stays on the lowest candidate when nothing lies below it", () => {
    expect(chooseResolution({ ...ring, ...ladder, start: 0.2 }).resolution).toBe(0.2);
  });
});

const MONDAY = new Date("2026-10-19T09:00:00Z");

const unit = (overrides: Partial<StoryUnitMeta>): StoryUnitMeta => ({
  kind: "conversation",
  hasDecision: false,
  replyCount: 0,
  assigned: false,
  startedAt: MONDAY,
  lastActivityAt: MONDAY,
  ...overrides,
});

const at = (iso: string) => {
  const date = new Date(iso);

  return { startedAt: date, lastActivityAt: date };
};

const passes = (units: Array.NonEmptyReadonlyArray<StoryUnitMeta>) => {
  const keys = Array.map(units, (_, index) => `u${index}`);

  return candidateClusters([keys], HashMap.fromIterable(Array.zip(keys, units))).length === 1;
};

describe("candidateClusters", () => {
  it("keeps three unassigned units active across two ISO weeks", () => {
    expect(
      passes([unit({}), unit(at("2026-10-25T20:00:00Z")), unit(at("2026-10-26T08:00:00Z"))]),
    ).toBe(true);
  });

  it("drops a cluster with fewer than two unassigned units", () => {
    const anchors = [
      unit({ assigned: true }),
      unit({ assigned: true, ...at("2026-10-27T08:00:00Z") }),
    ];

    expect(passes([unit({ kind: "call" }), ...anchors])).toBe(false);
  });

  it("drops a pair with neither a Decision nor a call", () => {
    expect(passes([unit({}), unit({ kind: "dmWindow", ...at("2026-10-27T08:00:00Z") })])).toBe(
      false,
    );
  });

  it("keeps a pair holding a call, which also brings a second kind", () => {
    expect(passes([unit({}), unit({ kind: "call" })])).toBe(true);
  });

  it("keeps a Decision pair across the Sunday to Monday boundary", () => {
    const sunday = unit(at("2026-10-25T23:30:00Z"));

    expect(passes([sunday, unit({ hasDecision: true, ...at("2026-10-26T00:30:00Z") })])).toBe(true);
  });

  it("drops one kind active only from Monday to Sunday of one ISO week", () => {
    const week = [unit({}), unit(at("2026-10-21T12:00:00Z")), unit(at("2026-10-25T23:59:00Z"))];

    expect(passes([unit({ hasDecision: true }), ...week])).toBe(false);
  });

  it("counts the span of one long unit", () => {
    const long = unit({
      hasDecision: true,
      startedAt: MONDAY,
      lastActivityAt: new Date("2026-10-27T08:00:00Z"),
    });

    expect(passes([long, unit(at("2026-10-20T08:00:00Z"))])).toBe(true);
  });

  it("ignores unit keys without metadata", () => {
    const meta = HashMap.make(["u0", unit({})], ["u1", unit({ kind: "call" })]);

    expect(
      candidateClusters(
        [
          ["u0", "u1", "missing"],
          ["u0", "missing"],
        ],
        meta,
      ),
    ).toStrictEqual([["u0", "u1", "missing"]]);
  });
});
