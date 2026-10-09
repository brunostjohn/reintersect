import type { ReadableGraph } from "@reintersect/agent-memory";
import type { PassportTerritory } from "#schema/passport";
import type { PassportGraphNode } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Number, Option } from "effect";
import { PASSPORT_LEIDEN_NODE_LIMIT } from "./constants";
import { passportSeed } from "./random";
import { detectTerritories, territoryChapter, weightedPairs } from "./territories";

const SEED = passportSeed("bearer");

const SELF = {
  id: "self",
  key: "member:bearer",
  name: "Bruno",
  type: "person",
  band: "self",
  salience: 1,
  firstSeenAt: 0,
  memberId: "bearer",
  avatar: null,
  mentions: 0,
} satisfies PassportGraphNode;

const node = (id: string, overrides: Partial<PassportGraphNode> = {}) =>
  ({
    id,
    key: `name:${id}`,
    name: id,
    type: "project",
    band: "unexplored",
    salience: 0.5,
    firstSeenAt: 0,
    memberId: null,
    avatar: null,
    mentions: 1,
    ...overrides,
  }) satisfies PassportGraphNode;

const pair = (left: string, right: string, weight = 2) => ({ left, right, weight });

const clique = (ids: ReadonlyArray<string>) =>
  Array.flatMap(ids, (left, index) =>
    Array.map(Array.drop(ids, index + 1), (right) => pair(left, right, 4)),
  );

const territoryIds = (groups: ReadonlyArray<{ readonly nodeIds: ReadonlyArray<string> }>) =>
  Array.map(groups, (group) => group.nodeIds);

const territory = (id: number, overrides: Partial<PassportTerritory> = {}) =>
  ({
    id,
    kind: "cluster",
    name: `t${id}`,
    angleStart: 0,
    angleEnd: 1,
    size: 5,
    affinity: 0,
    ...overrides,
  }) satisfies PassportTerritory;

describe("passport weighted pairs", () => {
  it("weights relations twice and co-mentions once per unordered pair", () => {
    const graph = {
      nodes: [],
      edges: [
        {
          source: "name:b",
          target: "name:a",
          relation: "uses",
          count: 3,
          firstSeenAt: new Date(0),
        },
        {
          source: "name:a",
          target: "name:ghost",
          relation: "uses",
          count: 1,
          firstSeenAt: new Date(0),
        },
      ],
      coMentions: [
        { left: "name:a", right: "name:b", count: 2 },
        { left: "name:a", right: "name:c", count: 1 },
      ],
    } satisfies ReadableGraph;
    const idOf = HashMap.fromIterable([
      ["name:a", "id-a"],
      ["name:b", "id-b"],
      ["name:c", "id-c"],
    ]);

    expect(weightedPairs({ graph, idOf })).toStrictEqual([
      { left: "id-a", right: "id-b", weight: 8 },
      { left: "id-a", right: "id-c", weight: 1 },
    ]);
  });
});

describe("passport territories", () => {
  const left = ["a1", "a2", "a3", "a4", "a5"];
  const right = ["b1", "b2", "b3", "b4", "b5"];
  const nodes = [
    SELF,
    ...Array.map(left, (id) => node(id, { band: "mine", salience: id === "a3" ? 0.9 : 0.5 })),
    ...Array.map(right, (id) => node(id, { band: "circles" })),
    node("loner", { salience: 0.95 }),
    node("pair-x", { salience: 0.2 }),
    node("pair-y", { salience: 0.3 }),
  ];
  const pairs = [
    ...clique(left),
    ...clique(right),
    pair("a5", "b1", 1),
    pair("pair-x", "pair-y", 6),
    pair("self", "a1", 9),
  ];

  it("splits two cliques joined by a bridge and scatters the rest last", () => {
    const { groups, territoryOf } = detectTerritories({ nodes, pairs, seed: SEED });

    expect(territoryIds(groups)).toStrictEqual([left, right, ["loner", "pair-x", "pair-y"]]);
    expect(Array.map(groups, (group) => group.kind)).toStrictEqual([
      "cluster",
      "cluster",
      "scattered",
    ]);
    expect(Array.map(groups, (group) => group.size)).toStrictEqual([5, 5, 3]);
    expect(HashMap.get(territoryOf, "self")).toStrictEqual(Option.some(0));
    expect(HashMap.get(territoryOf, "b4")).toStrictEqual(Option.some(1));
    expect(HashMap.get(territoryOf, "pair-y")).toStrictEqual(Option.some(2));
  });

  it("names clusters by intra weight and the scattered territory by salience", () => {
    const weighted = [...pairs, pair("b2", "b3", 5), pair("a4", "a2", 3)];
    const { groups } = detectTerritories({ nodes, pairs: weighted, seed: SEED });

    expect(Array.map(groups, (group) => group.name)).toStrictEqual(["a2", "b2", "loner"]);
  });

  it("measures affinity as the bearer's share of each territory", () => {
    const { groups } = detectTerritories({ nodes, pairs, seed: SEED });

    expect(Array.map(groups, (group) => group.affinity)).toStrictEqual([0.8, 0.2, 0]);
    expect(Number.sumAll(Array.map(groups, (group) => group.affinity))).toBeCloseTo(1, 3);
  });

  it("orders clusters by affinity before size", () => {
    const { groups } = detectTerritories({
      nodes: [
        SELF,
        ...Array.map(left, (id) => node(id)),
        node("a6"),
        ...Array.map(right, (id) => node(id, { band: "circles" })),
      ],
      pairs: [...clique([...left, "a6"]), ...clique(right)],
      seed: SEED,
    });

    expect(territoryIds(groups)).toStrictEqual([right, [...left, "a6"]]);
    expect(Array.map(groups, (group) => group.affinity)).toStrictEqual([1, 0]);
  });

  it("reports zero affinity everywhere when nothing is the bearer's", () => {
    const { groups } = detectTerritories({
      nodes: [SELF, ...Array.map(left, (id) => node(id))],
      pairs: clique(left),
      seed: SEED,
    });

    expect(Array.map(groups, (group) => group.affinity)).toStrictEqual([0]);
  });

  it("ignores the input order of nodes and pairs", () => {
    const forward = detectTerritories({ nodes, pairs, seed: SEED });
    const reversed = detectTerritories({
      nodes: Array.reverse(nodes),
      pairs: Array.reverse(pairs),
      seed: SEED,
    });
    const territoriesOf = (territoryOf: HashMap.HashMap<string, number>) =>
      Array.map(nodes, (entry) => HashMap.get(territoryOf, entry.id));

    expect(reversed.groups).toStrictEqual(forward.groups);
    expect(territoriesOf(reversed.territoryOf)).toStrictEqual(territoriesOf(forward.territoryOf));
  });

  it("keeps at most eleven clusters and scatters the smallest", () => {
    const triangles = Array.makeBy(13, (index) =>
      Array.map(["x", "y", "z"], (suffix) => `t${String(index).padStart(2, "0")}${suffix}`),
    );
    const { groups } = detectTerritories({
      nodes: [SELF, ...Array.flatMap(triangles, (ids) => Array.map(ids, (id) => node(id)))],
      pairs: Array.flatMap(triangles, clique),
      seed: SEED,
    });

    expect(Array.map(groups, (group) => group.kind)).toStrictEqual([
      ...Array.makeBy(11, () => "cluster"),
      "scattered",
    ]);
    expect(Option.map(Array.last(groups), (group) => group.nodeIds)).toStrictEqual(
      Option.some([...triangles[11], ...triangles[12]]),
    );
  });

  it("attaches nodes beyond the Leiden limit to their strongest clustered neighbour", () => {
    const fillers = Array.makeBy(PASSPORT_LEIDEN_NODE_LIMIT - 10, (index) =>
      node(`filler-${String(index).padStart(4, "0")}`, { salience: 0.5 }),
    );
    const { groups, territoryOf } = detectTerritories({
      nodes: [
        SELF,
        ...Array.map(left, (id) => node(id, { salience: 0.9 })),
        ...Array.map(right, (id) => node(id, { salience: 0.9 })),
        ...fillers,
        node("late-left", { salience: 0.1 }),
        node("late-right", { salience: 0.1 }),
        node("late-alone", { salience: 0.1 }),
      ],
      pairs: [
        ...clique(left),
        ...clique(right),
        pair("late-left", "b2", 5),
        pair("late-left", "a2", 1),
        pair("late-right", "b4", 3),
        pair("late-right", "a1", 3),
        pair("late-right", "a2", 2),
        pair("late-alone", "late-left", 9),
      ],
      seed: SEED,
    });
    const territoryOfId = (id: string) => HashMap.get(territoryOf, id);

    expect(Array.map(Array.take(groups, 2), (group) => group.size)).toStrictEqual([6, 6]);
    expect(Array.map(Array.take(groups, 2), (group) => group.name)).toStrictEqual(["a1", "b2"]);
    expect(territoryOfId("late-left")).toStrictEqual(territoryOfId("b2"));
    expect(territoryOfId("late-right")).toStrictEqual(territoryOfId("a1"));
    expect(territoryOfId("a1")).not.toStrictEqual(territoryOfId("b4"));
    expect(territoryOfId("late-alone")).toStrictEqual(Option.some(groups.length - 1));
  });
});

describe("passport territory chapter", () => {
  it("takes the first territory and up to two more with real affinity", () => {
    expect(
      territoryChapter([
        territory(0, { affinity: 0.6 }),
        territory(1, { affinity: 0.2 }),
        territory(2, { affinity: 0.12 }),
        territory(3, { affinity: 0.08 }),
      ]),
    ).toStrictEqual(Option.some([0, 1, 2]));
  });

  it("drops followers below the affinity floor", () => {
    expect(
      territoryChapter([
        territory(0, { affinity: 0.05 }),
        territory(1, { affinity: 0.04 }),
        territory(2, { kind: "scattered", affinity: 0.91 }),
      ]),
    ).toStrictEqual(Option.some([0]));
  });

  it("is empty when no cluster has any affinity", () => {
    expect(
      territoryChapter([territory(0), territory(1, { kind: "scattered", affinity: 1 })]),
    ).toStrictEqual(Option.none());
  });
});
