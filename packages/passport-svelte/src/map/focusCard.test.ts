import type { Passport, PassportNode } from "@reintersect/effect/types/passport";
import { describe, expect, it } from "vitest";
import { formatMonthYear } from "#model/format.ts";
import { toScene } from "#model/scene.ts";
import { focusAnnouncement, focusCardModel, focusKeep, nodeName, nodeTypeLabel } from "./focusCard";

const DAY = 86_400_000;

const START = Date.UTC(2026, 0, 5);

const node = (overrides: Partial<PassportNode>): PassportNode => ({
  id: "node",
  name: "Node",
  type: "project",
  band: "mine",
  angle: 0,
  radius: 0.3,
  span: 0.05,
  salience: 0.5,
  territory: 0,
  firstSeenAt: START,
  memberId: null,
  avatar: null,
  ...overrides,
});

const NODES = [
  node({ id: "self", name: "Ada Lovelace", type: "person", band: "self", radius: 0, span: 0 }),
  node({ id: "engine", name: "Analytical Engine", angle: 0.2, salience: 0.9 }),
  node({ id: "babbage", name: "Charles Babbage", type: "person", angle: 0.6, salience: 0.4 }),
  node({ id: "royal", name: "Royal Society", type: "organisation", band: "circles", radius: 0.5 }),
  node({ id: "notes", name: "Sketch notes", type: "document", band: "unexplored", radius: 0.8 }),
  node({ id: "mill", name: "The Mill", angle: 1, salience: 0.7 }),
  node({ id: "cards", name: "Punched cards", angle: 1.4, salience: 0.2 }),
  node({ id: "london", name: "London", type: "place", band: "circles", angle: 2, radius: 0.6 }),
  node({ id: "lonely", name: "Lonely idea", band: "unexplored", angle: 3, radius: 0.9 }),
  node({ id: "loom", name: "Jacquard loom", band: "circles", salience: 0.8, radius: 0.5 }),
  node({ id: "rome", name: "Rome", type: "place", band: "unexplored", salience: 0.1 }),
] as const;

type EdgeRow = readonly [source: number, target: number, relation: string, day: number];

const edgesOf = (rows: ReadonlyArray<EdgeRow>) =>
  rows.map(([source, target, relation, day]) => ({
    source,
    target,
    relation,
    firstSeenAt: START + day * DAY,
  }));

const ENGINE = 1;

const passportWith = (edges: Passport["edges"]): Passport => ({
  bearer: {
    memberId: "member-ada",
    name: "Ada Lovelace",
    firstName: "Ada",
    avatar: null,
    joinedAt: START,
    workspace: { name: "Northwind", logo: null },
  },
  timeline: { startAt: START, endAt: START + 30 * DAY },
  readout: { circles: 1, circleJoinedAt: [START], people: 1, things: 7 },
  territories: [
    { id: 0, kind: "cluster", name: "Engines", angleStart: -3, angleEnd: 3, size: 8, affinity: 1 },
  ],
  nodes: NODES,
  edges,
  chapters: { people: null, territory: null, decisions: null },
});

const EDGES = edgesOf([
  [ENGINE, 4, "inspired_by", 1],
  [ENGINE, 2, "designed_by", 2],
  [ENGINE, 5, "part_of", 3],
  [3, ENGINE, "reviewed", 4],
  [0, ENGINE, "works_on", 5],
  [ENGINE, 6, "uses", 9],
  [ENGINE, 6, "reads", 6],
  [ENGINE, 7, "located_in", 7],
  [ENGINE, 2, "designed__by_", 8],
]);

const SCENE = toScene(passportWith(EDGES));

const HUB_EDGES = edgesOf([
  [ENGINE, 3, "uses", 1],
  [ENGINE, 5, "uses", 2],
  [9, ENGINE, "zips_past", 3],
  [4, ENGINE, "mentions", 4],
  [ENGINE, 2, "works_with", 5],
  [ENGINE, 7, "works_with", 6],
  [ENGINE, 6, "works_with", 7],
  [10, ENGINE, "mentions", 8],
  [ENGINE, 8, "uses", 9],
  [ENGINE, 5, "mentions", 10],
]);

const HUB = toScene(passportWith(HUB_EDGES));

const rowsOf = (model: ReturnType<typeof focusCardModel>) =>
  model.rows.map((row) => [row.verb, row.index, row.repeat]);

describe("focusCardModel", () => {
  it("describes the focused node with its band, type, territory and first sighting", () => {
    const model = focusCardModel(SCENE, ENGINE);

    expect(model).toMatchObject({
      yours: true,
      band: "Yours",
      glyph: "square",
      title: "Analytical Engine",
      meta: `Project in Engines · since ${formatMonthYear(START)}`,
      connections: 6,
      more: 0,
    });
    expect(focusCardModel(SCENE, 3)).toMatchObject({
      yours: false,
      band: "Your circles",
      glyph: "triangle",
    });
    expect(focusCardModel(SCENE, 4)).toMatchObject({ band: "Further out", glyph: "diamond" });
    expect(focusCardModel(SCENE, SCENE.selfIndex)).toMatchObject({ title: "You", band: "You" });
  });

  it("lists each neighbour once, first edge first, without you", () => {
    expect(rowsOf(focusCardModel(SCENE, ENGINE))).toStrictEqual([
      ["part of", 5, false],
      ["designed by", 2, false],
      ["uses", 6, false],
      ["reviewed by", 3, false],
      ["located in", 7, false],
      ["inspired by", 4, false],
    ]);
  });

  it("describes each row from the entity's side", () => {
    const [row] = focusCardModel(SCENE, 6).rows;

    expect(row).toStrictEqual({
      verb: "used by",
      repeat: false,
      index: ENGINE,
      name: "Analytical Engine",
      yours: true,
      glyph: "square",
    });
  });

  it("groups rows by verb, yours-heavy and larger groups first, and caps them at seven", () => {
    const model = focusCardModel(HUB, ENGINE);

    expect(model.connections).toBe(9);
    expect(model.more).toBe(2);
    expect(rowsOf(model)).toStrictEqual([
      ["works with", 2, false],
      ["works with", 6, true],
      ["works with", 7, true],
      ["uses", 5, false],
      ["uses", 3, true],
      ["uses", 8, true],
      ["mentioned by", 4, false],
    ]);
  });

  it("turns relations into words and falls back to linked to for unknown inverses", () => {
    const outgoing = toScene(
      passportWith(
        edgesOf([
          [ENGINE, 5, "__depends__on_", 1],
          [ENGINE, 6, "uses_API", 2],
          [ENGINE, 2, "reports to", 3],
        ]),
      ),
    );

    expect(focusCardModel(outgoing, ENGINE).rows.map((row) => row.verb)).toStrictEqual([
      "depends on",
      "reports to",
      "uses API",
    ]);
    expect(focusCardModel(outgoing, 5).rows[0].verb).toBe("needed by");
    expect(focusCardModel(outgoing, 2).rows[0].verb).toBe("manages");
    expect(focusCardModel(outgoing, 6).rows[0].verb).toBe("linked to");
  });

  it("has no rows for a node without connections", () => {
    expect(focusCardModel(SCENE, 8)).toMatchObject({ connections: 0, rows: [], more: 0 });
  });
});

describe("focusKeep", () => {
  it("keeps the focused node and its neighbours lit", () => {
    const keep = focusKeep(SCENE, 2);

    expect([...keep.keys()].filter((index) => keep[index] === 1)).toStrictEqual([ENGINE, 2]);
  });
});

describe("node labels", () => {
  it("names the bearer You and other nodes by name and type", () => {
    expect(nodeName(SCENE, 0)).toBe("You");
    expect(nodeName(SCENE, 3)).toBe("Royal Society");
    expect(nodeTypeLabel(SCENE, 0)).toBe("You");
    expect(nodeTypeLabel(SCENE, 3)).toBe("Organization");
    expect(nodeTypeLabel(SCENE, 2)).toBe("Person");
  });

  it("announces the name, type and connection count", () => {
    expect(focusAnnouncement(SCENE, ENGINE)).toBe("Analytical Engine, Project. 6 connections.");
    expect(focusAnnouncement(SCENE, 2)).toBe("Charles Babbage, Person. 1 connection.");
  });

  it("announces only the type and connection count for a node with no name", () => {
    const unnamed = { ...SCENE, names: SCENE.names.map(() => "") };

    expect(focusAnnouncement(unnamed, ENGINE)).toBe("Project. 6 connections.");
  });
});
