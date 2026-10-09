import type { Passport, PassportNode } from "@reintersect/effect/types/passport";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { BAND_INDEX, BAND_MINE, DAY_MS } from "./constants";
import { LAND_FROM_MS, LAND_SPAN_MS } from "./intro";
import { toSceneWorld } from "./world";

const TYPICAL = makePassportFixture(PASSPORT_FIXTURES.typical);

const WORLD = toSceneWorld(TYPICAL);

const TOP_ANGLE = -0.78 * Math.PI;

const SPANS = [
  [0.25, 0.6],
  [0.66, 0.82],
  [0.86, 0.98],
];

const START = Date.UTC(2026, 0, 5);

const HOUR_MS = 3_600_000;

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

const SELF = node({ id: "self", type: "person", band: "self", radius: 0, span: 0, salience: 1 });

const mini = (nodes: ReadonlyArray<PassportNode>): Passport => ({
  ...TYPICAL,
  timeline: { startAt: START, endAt: START + 30 * DAY_MS },
  territories: [
    { id: 0, kind: "cluster", name: "Atlas", angleStart: 1, angleEnd: 2, size: 2, affinity: 0.8 },
    { id: 1, kind: "cluster", name: "Billing", angleStart: 3, angleEnd: 4, size: 1, affinity: 0.2 },
  ],
  nodes: [SELF, ...nodes],
  edges: [],
});

const bandOf = (index: number) => BAND_INDEX[TYPICAL.nodes[index].band];

const salienceOf = (index: number) => Math.fround(TYPICAL.nodes[index].salience);

const reach = (index: number) => Math.hypot(WORLD.x[index], WORLD.y[index]);

const pairs = (order: Uint32Array) => [...order].slice(1).map((index, at) => [order[at], index]);

describe("toSceneWorld", () => {
  it("turns the top territory to -0.78π and every angle by the same rotation", () => {
    const rotation = WORLD.territories[0].start - TYPICAL.territories[0].angleStart;
    const unturned = WORLD.territories.filter(
      (entry, at) =>
        Math.abs(entry.start - TYPICAL.territories[at].angleStart - rotation) > 1e-9 ||
        Math.abs(entry.end - TYPICAL.territories[at].angleEnd - rotation) > 1e-9 ||
        Math.abs(entry.mid - (entry.start + entry.end) / 2) > 1e-9,
    );
    const drifted = [...WORLD.others].filter((index) => {
      const turned = Math.atan2(WORLD.y[index], WORLD.x[index]);

      return Math.abs(Math.sin((turned - TYPICAL.nodes[index].angle - rotation) / 2)) > 1e-5;
    });

    expect(WORLD.territories[0].mid).toBeCloseTo(TOP_ANGLE, 9);
    expect(unturned).toEqual([]);
    expect(drifted).toEqual([]);
  });

  it.each([1, 2, 3])("maps band %i's radius range onto its span", (band) => {
    const members = TYPICAL.nodes.flatMap((entry, index) =>
      BAND_INDEX[entry.band] === band ? [index] : [],
    );
    const radii = members.map((index) => TYPICAL.nodes[index].radius);
    const [from, to] = SPANS[band - 1];
    const outside = members.filter(
      (index) => reach(index) < from - 1e-5 || reach(index) > to + 1e-5,
    );

    expect(members.length).toBeGreaterThan(1);
    expect(reach(members[radii.indexOf(Math.min(...radii))])).toBeCloseTo(from, 5);
    expect(reach(members[radii.indexOf(Math.max(...radii))])).toBeCloseTo(to, 5);
    expect(outside).toEqual([]);
  });

  it("keeps you at the origin and out of the others", () => {
    const self = TYPICAL.nodes.findIndex((entry) => entry.band === "self");

    expect([WORLD.x[self], WORLD.y[self]]).toEqual([0, 0]);
    expect([...WORLD.others]).not.toContain(self);
    expect(WORLD.others).toHaveLength(TYPICAL.nodes.length - 1);
  });

  it("counts whole days and orders yours by day, then by salience", () => {
    const yours = TYPICAL.nodes.flatMap((entry, index) => (entry.band === "mine" ? [index] : []));
    const offDay = TYPICAL.nodes.filter(
      (entry, index) =>
        !Number.isInteger(WORLD.day[index]) ||
        Math.abs(WORLD.day[index] * DAY_MS - (entry.firstSeenAt - TYPICAL.timeline.startAt)) >
          DAY_MS / 2,
    );
    const misordered = pairs(WORLD.mine).filter(
      ([before, after]) =>
        WORLD.day[before] > WORLD.day[after] ||
        (WORLD.day[before] === WORLD.day[after] && salienceOf(before) < salienceOf(after)),
    );

    expect(offDay).toEqual([]);
    expect([...WORLD.mine].sort((left, right) => left - right)).toEqual(yours);
    expect(misordered).toEqual([]);
  });

  it("orders priority by band, then by salience", () => {
    const misordered = pairs(WORLD.priority).filter(
      ([before, after]) =>
        bandOf(before) > bandOf(after) ||
        (bandOf(before) === bandOf(after) && salienceOf(before) < salienceOf(after)),
    );

    expect([...WORLD.priority].sort((left, right) => left - right)).toEqual([...WORLD.others]);
    expect(misordered).toEqual([]);
  });

  it("lands your connections between 800 and 3800 ms, in order", () => {
    const landings = [...WORLD.mine].map((index) => WORLD.landAtMs[index]);
    const elsewhere = [...WORLD.landAtMs].filter((_value, index) => bandOf(index) !== BAND_MINE);

    expect(landings[0]).toBe(LAND_FROM_MS);
    expect(landings.at(-1)).toBe(LAND_FROM_MS + LAND_SPAN_MS);
    expect(landings.every((value, at) => at === 0 || landings[at - 1] <= value)).toBe(true);
    expect(elsewhere.every((value) => value === 0)).toBe(true);
  });

  it("lands a lone node at the start and spreads equal days by rank", () => {
    const lone = toSceneWorld(mini([node({ radius: 0.33, firstSeenAt: START + 36 * HOUR_MS })]));
    const sameDay = toSceneWorld(
      mini([
        node({ salience: 0.1, firstSeenAt: START + 10 * HOUR_MS }),
        node({ salience: 0.9 }),
        node({ salience: 0.5 }),
      ]),
    );

    expect(lone.landAtMs[1]).toBe(LAND_FROM_MS);
    expect(lone.day[1]).toBe(2);
    expect(Math.hypot(lone.x[1], lone.y[1])).toBeCloseTo(SPANS[0][0], 6);
    expect([...sameDay.day]).toEqual([0, 0, 0, 0]);
    expect([...sameDay.mine]).toEqual([2, 3, 1]);
    expect([...sameDay.mine].map((index) => sameDay.landAtMs[index])).toEqual(
      [0, 0.275, 0.55].map((share) => Math.fround(LAND_FROM_MS + LAND_SPAN_MS * share)),
    );
  });

  it("counts yours and everything per territory", () => {
    const counted = TYPICAL.territories.map(({ id }) => {
      const inside = TYPICAL.nodes.filter(
        (entry) => entry.band !== "self" && entry.territory === id,
      );

      return { mine: inside.filter((entry) => entry.band === "mine").length, total: inside.length };
    });

    expect(WORLD.territories.map(({ mine, total }) => ({ mine, total }))).toEqual(counted);
    expect(WORLD.maxMine).toBe(Math.max(...counted.map(({ mine }) => mine)));
    expect(counted.reduce((sum, { mine }) => sum + mine, 0)).toBe(WORLD.mine.length);
  });

  it("keeps maxMine at 1 and lands nothing when none of it is yours", () => {
    const world = toSceneWorld(
      mini([node({ band: "circles", territory: 1 }), node({ band: "unexplored" })]),
    );

    expect(world.mine).toHaveLength(0);
    expect(world.maxMine).toBe(1);
    expect([...world.landAtMs]).toEqual([0, 0, 0]);
    expect(world.territories.map(({ mine, total }) => [mine, total])).toEqual([
      [0, 1],
      [0, 1],
    ]);
    expect(world.territories[0].mid).toBeCloseTo(TOP_ANGLE, 9);
    expect(Math.hypot(world.x[1], world.y[1])).toBeCloseTo(SPANS[1][0], 6);
  });
});
