import type { ReadableGraph, ReadableGraphNode } from "@reintersect/agent-memory";
import type { PassportNode } from "#schema/passport";
import type { PassportGraphNode, PassportTerritoryGroup } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Number } from "effect";
import { PASSPORT_BAND_RADII, PASSPORT_SECTOR_GAP } from "./constants";
import { passportEdges } from "./edges";
import { layoutPassport } from "./layout";
import { buildPassportNodes } from "./nodes";
import { passportSeed } from "./random";
import { detectTerritories, weightedPairs } from "./territories";

const BEARER = { memberId: "bearer", name: "Bruno", joinedAt: Date.UTC(2025, 11, 1) };

const SEED = passportSeed(BEARER.memberId);

const FULL_TURN = 2 * Math.PI;

const day = (offset: number) => new Date(Date.UTC(2026, 0, 1 + offset));

const entity = (key: string, index: number, overrides: Partial<ReadableGraphNode> = {}) =>
  ({
    key,
    name: key.slice(5),
    type: "project",
    memberId: null,
    mentions: 1 + (index % 5),
    firstSeenAt: day(index % 9),
    touched: false,
    inCircle: false,
    ...overrides,
  }) satisfies ReadableGraphNode;

const keysOf = (prefix: string, count: number) =>
  Array.makeBy(count, (index) => `name:${prefix}${String(index).padStart(2, "0")}`);

const cliqueEdges = (keys: ReadonlyArray<string>) =>
  Array.flatMap(keys, (source, index) =>
    Array.map(Array.drop(keys, index + 1), (target) => ({
      source,
      target,
      relation: "works_with",
      count: 1 + (index % 3),
      firstSeenAt: day(index),
    })),
  );

const MINE = keysOf("mine-", 12);

const CIRCLE = keysOf("circle-", 12);

const FAR = keysOf("far-", 12);

const LONERS = keysOf("loner-", 5);

const GRAPH = {
  nodes: [
    entity("member:bearer", 0, { type: "person", memberId: "bearer", touched: true }),
    ...Array.map(MINE, (key, index) => entity(key, index, { touched: true })),
    ...Array.map(CIRCLE, (key, index) => entity(key, index, { inCircle: true })),
    ...Array.map(FAR, (key, index) => entity(key, index)),
    ...Array.map(LONERS, (key, index) => entity(key, index)),
  ],
  edges: [
    ...cliqueEdges(MINE),
    ...cliqueEdges(CIRCLE),
    ...cliqueEdges(FAR),
    ...Array.map(Array.take(MINE, 4), (target, index) => ({
      source: "member:bearer",
      target,
      relation: "owns",
      count: 2,
      firstSeenAt: day(index),
    })),
    { source: MINE[0], target: CIRCLE[0], relation: "depends_on", count: 1, firstSeenAt: day(4) },
  ],
  coMentions: [
    { left: MINE[1], right: MINE[2], count: 3 },
    { left: CIRCLE[3], right: FAR[3], count: 1 },
  ],
} satisfies ReadableGraph;

const computePassport = (graph: ReadableGraph) => {
  const { nodes, idOf } = buildPassportNodes({
    graph,
    bearer: BEARER,
    members: HashMap.empty(),
    orgId: "org-1",
  });
  const { groups, territoryOf } = detectTerritories({
    nodes,
    pairs: weightedPairs({ graph, idOf }),
    seed: SEED,
  });
  const layout = layoutPassport({ nodes, groups, territoryOf, seed: SEED });

  return { ...layout, edges: passportEdges({ graph, idOf, nodes: layout.nodes }) };
};

const graphNode = (id: string, overrides: Partial<PassportGraphNode> = {}) =>
  ({
    id,
    key: `name:${id}`,
    name: id,
    type: "project",
    band: "mine",
    salience: 0.5,
    firstSeenAt: 0,
    memberId: null,
    avatar: null,
    mentions: 1,
    ...overrides,
  }) satisfies PassportGraphNode;

const SELF = graphNode("self", { key: "member:bearer", band: "self", salience: 1 });

const cluster = (name: string, members: ReadonlyArray<PassportGraphNode>) =>
  ({
    kind: "cluster",
    name,
    size: members.length,
    affinity: 0,
    nodeIds: Array.map(members, (member) => member.id),
  }) satisfies PassportTerritoryGroup;

const territoryMap = (groups: ReadonlyArray<PassportTerritoryGroup>) =>
  HashMap.fromIterable([
    ["self", 0] as const,
    ...Array.flatMap(groups, (group, territory) =>
      Array.map(group.nodeIds, (id) => [id, territory] as const),
    ),
  ]);

const collisions = (nodes: ReadonlyArray<PassportNode>) =>
  Array.flatMap(nodes, (left, index) =>
    Array.filter(
      Array.drop(nodes, index + 1),
      (right) =>
        left.band !== "self" &&
        left.band === right.band &&
        left.territory === right.territory &&
        Math.abs(left.angle - right.angle) < (left.span + right.span) / 2 + 0.002 - 1e-4 &&
        Math.abs(left.radius - right.radius) <
          (0.02 + 0.014 * (left.salience + right.salience)) / 2 - 1e-4,
    ),
  );

const isRounded = (value: number) => Number.round(value, 4) === value;

describe("passport layout", () => {
  const passport = computePassport(GRAPH);

  it("puts the bearer at the centre of the first territory", () => {
    const [self] = passport.nodes;
    const [first] = passport.territories;

    expect(self).toMatchObject({ band: "self", radius: 0, span: 0, territory: 0, salience: 1 });
    expect(self.angle).toBeCloseTo((first.angleStart + first.angleEnd) / 2, 3);
  });

  it("keeps radii inside bands and angles inside sectors", () => {
    for (const node of Array.drop(passport.nodes, 1)) {
      const sector = passport.territories[node.territory];
      const band = PASSPORT_BAND_RADII[node.band === "self" ? "mine" : node.band];

      expect(node.radius).toBeGreaterThanOrEqual(band.min);
      expect(node.radius).toBeLessThanOrEqual(band.max);
      expect(node.angle).toBeGreaterThan(sector.angleStart);
      expect(node.angle).toBeLessThan(sector.angleEnd);
    }

    expect(Array.map(Array.drop(passport.nodes, 1), (node) => node.band)).toContain("circles");
    expect(Array.map(Array.drop(passport.nodes, 1), (node) => node.band)).toContain("unexplored");
  });

  it("tiles the circle with the primary territory centred at minus a quarter turn", () => {
    const { territories } = passport;
    const widths = Array.map(territories, (territory) => territory.angleEnd - territory.angleStart);
    const [first] = territories;

    expect(Array.map(territories, (territory) => territory.id)).toStrictEqual(
      Array.makeBy(territories.length, (index) => index),
    );
    expect(Array.map(territories, (territory) => territory.kind)).toStrictEqual([
      "cluster",
      "cluster",
      "cluster",
      "scattered",
    ]);
    expect(first.angleStart).toBeGreaterThanOrEqual(0);
    expect(first.angleStart).toBeLessThan(FULL_TURN);
    expect((first.angleStart + first.angleEnd) / 2).toBeCloseTo(FULL_TURN - Math.PI / 4, 3);
    expect(Number.sumAll(widths) + territories.length * PASSPORT_SECTOR_GAP).toBeCloseTo(
      FULL_TURN,
      3,
    );

    for (const [index, territory] of Array.drop(territories, 1).entries()) {
      expect(territory.angleStart - territories[index].angleEnd).toBeCloseTo(
        PASSPORT_SECTOR_GAP,
        3,
      );
    }
  });

  it("orders nodes self first, then by first seen, salience and id", () => {
    const rest = Array.drop(passport.nodes, 1);

    expect(passport.nodes[0].band).toBe("self");

    for (const [index, node] of Array.drop(rest, 1).entries()) {
      const previous = rest[index];

      expect(previous.firstSeenAt).toBeLessThanOrEqual(node.firstSeenAt);
      expect(
        previous.firstSeenAt < node.firstSeenAt ||
          previous.salience > node.salience ||
          (previous.salience === node.salience && previous.id < node.id),
      ).toBe(true);
    }
  });

  it("rounds every float to four decimals", () => {
    const floats = [
      ...Array.flatMap(passport.nodes, (node) => [
        node.angle,
        node.radius,
        node.span,
        node.salience,
      ]),
      ...Array.flatMap(passport.territories, (territory) => [
        territory.angleStart,
        territory.angleEnd,
        territory.affinity,
      ]),
    ];

    expect(Array.every(floats, isRounded)).toBe(true);
  });

  it("is byte-identical across runs and input orders", () => {
    const reversed = {
      nodes: Array.reverse(GRAPH.nodes),
      edges: Array.reverse(GRAPH.edges),
      coMentions: Array.reverse(GRAPH.coMentions),
    };

    expect(JSON.stringify(computePassport(GRAPH))).toBe(JSON.stringify(passport));
    expect(JSON.stringify(computePassport(reversed))).toBe(JSON.stringify(passport));
  });

  it("separates every name in a crowded territory", () => {
    const crowded = Array.makeBy(600, (index) =>
      graphNode(`crowd-${String(index).padStart(3, "0")}`, {
        salience: ((index * 37) % 100) / 100,
      }),
    );
    const others = Array.makeBy(250, (index) =>
      graphNode(`other-${String(index).padStart(3, "0")}`, { band: "unexplored", salience: 0.1 }),
    );
    const groups = [
      cluster("crowd", crowded),
      ...Array.makeBy(5, (index) =>
        cluster(`other-${index}`, Array.take(Array.drop(others, index * 50), 50)),
      ),
    ];
    const { nodes, territories } = layoutPassport({
      nodes: [SELF, ...crowded, ...others],
      groups,
      territoryOf: territoryMap(groups),
      seed: SEED,
    });

    expect(territories[0].angleEnd - territories[0].angleStart).toBeLessThan(4.5);
    expect(collisions(nodes)).toStrictEqual([]);
  });

  it("moves other territories only by sector re-sizing when a node appears", () => {
    const steady = Array.makeBy(6, (index) =>
      graphNode(`steady-${index}`, { salience: index / 6 }),
    );
    const growing = Array.makeBy(7, (index) =>
      graphNode(`growing-${index}`, { band: "unexplored", salience: index / 7 }),
    );
    const layoutWith = (members: ReadonlyArray<PassportGraphNode>) => {
      const groups = [cluster("steady", steady), cluster("growing", members)];

      return layoutPassport({
        nodes: [SELF, ...steady, ...members],
        groups,
        territoryOf: territoryMap(groups),
        seed: SEED,
      });
    };
    const before = layoutWith(Array.take(growing, 6));
    const after = layoutWith(growing);
    const placement = (result: ReturnType<typeof layoutWith>) =>
      Array.map(Array.take(Array.drop(result.nodes, 1), 6), (node) => {
        const sector = result.territories[node.territory];
        const pad = Math.min(0.01, 0.1 * (sector.angleEnd - sector.angleStart));

        return {
          radius: node.radius,
          span: node.span,
          offset:
            (node.angle - sector.angleStart - pad) /
            (sector.angleEnd - sector.angleStart - 2 * pad),
        };
      });

    expect(after.territories[0].angleStart).not.toBe(before.territories[0].angleStart);

    for (const [index, moved] of placement(after).entries()) {
      const original = placement(before)[index];

      expect(moved.radius).toBe(original.radius);
      expect(moved.span).toBe(original.span);
      expect(moved.offset).toBeCloseTo(original.offset, 3);
    }
  });

  it("places a lone bearer at the primary angle", () => {
    const { nodes, territories } = layoutPassport({
      nodes: [SELF],
      groups: [],
      territoryOf: HashMap.fromIterable([["self", 0] as const]),
      seed: SEED,
    });

    expect(territories).toStrictEqual([]);
    expect(nodes[0]).toMatchObject({ radius: 0, span: 0, territory: 0 });
    expect(nodes[0].angle).toBe(Number.round(FULL_TURN - Math.PI / 4, 4));
  });
});
