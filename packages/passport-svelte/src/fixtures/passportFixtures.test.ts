import type { Passport } from "@reintersect/effect/types/passport";
import { PassportSchema } from "@reintersect/effect/types/passport";
import { Array, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { BAND_RADII, TAU, WEEK_MS } from "#model/constants.ts";
import { mondayOf } from "#model/series.ts";
import { MAX_EDGES, MAX_EDGES_PER_NODE } from "./edgeFixtures";
import { normalizeAngle } from "./layoutFixtures";
import {
  makePassportFixture,
  PASSPORT_FIXTURES,
  type PassportFixtureName,
} from "./passportFixtures";

const FIXTURES = Object.entries(PASSPORT_FIXTURES).map(
  ([name, options]): [PassportFixtureName, Passport] => [
    name as PassportFixtureName,
    makePassportFixture(options),
  ],
);

const fixture = (name: PassportFixtureName) =>
  FIXTURES.find(([candidate]) => candidate === name)?.[1] ??
  makePassportFixture(PASSPORT_FIXTURES[name]);

const ringOverlaps = (passport: Passport) => {
  const rings = Array.groupBy(
    passport.nodes.filter((node) => node.band !== "self"),
    (node) => `${node.band}:${node.radius}`,
  );

  return Object.values(rings).flatMap((ring) => {
    const arcs = ring
      .map((node) => {
        const start = normalizeAngle(node.angle - node.span / 2);

        return { id: node.id, start, end: start + node.span };
      })
      .sort((left, right) => left.start - right.start);

    return arcs.filter((arc, index) => {
      const next = arcs[(index + 1) % arcs.length];
      const nextStart = index === arcs.length - 1 ? next.start + TAU : next.start;

      return arcs.length > 1 && arc.end > nextStart + 1e-9;
    });
  });
};

describe("makePassportFixture", () => {
  it("is deterministic by seed", () => {
    expect(makePassportFixture(PASSPORT_FIXTURES.small)).toEqual(fixture("small"));
    expect(makePassportFixture({ ...PASSPORT_FIXTURES.small, seed: 24 })).not.toEqual(
      fixture("small"),
    );
  });

  it.each(FIXTURES)("%s round-trips through the backend schema", (_, passport) => {
    const encoded = Schema.encodeSync(PassportSchema)(passport);

    expect(Schema.decodeUnknownSync(PassportSchema)(JSON.parse(JSON.stringify(encoded)))).toEqual(
      passport,
    );
  });

  it.each(FIXTURES)("%s has exactly one self node at the origin, first", (_, passport) => {
    const selves = passport.nodes.filter((node) => node.band === "self");

    expect(selves).toHaveLength(1);
    expect(passport.nodes[0]).toMatchObject({
      band: "self",
      type: "person",
      radius: 0,
      span: 0,
      territory: 0,
      memberId: passport.bearer.memberId,
    });
  });

  it.each(FIXTURES)(
    "%s keeps radii inside the A8 bands and arcs apart on each ring",
    (_, passport) => {
      const outside = passport.nodes.filter((node) => {
        if (node.band === "self") return false;

        const [inner, outer] = BAND_RADII[node.band];

        return node.radius < inner || node.radius > outer;
      });

      expect(outside).toEqual([]);
      expect(ringOverlaps(passport)).toEqual([]);
    },
  );

  it.each(FIXTURES)("%s places node angles inside their territory", (_, passport) => {
    const strays = passport.nodes.slice(1).filter((node) => {
      const territory = passport.territories[node.territory];
      const offset = normalizeAngle(node.angle - territory.angleStart);

      return offset > territory.angleEnd - territory.angleStart + 1e-4;
    });

    expect(strays).toEqual([]);
  });

  it.each(FIXTURES)("%s orders nodes, edges and territories like the backend", (_, passport) => {
    const rest = passport.nodes.slice(1);
    const scattered = passport.territories.filter((territory) => territory.kind === "scattered");

    expect(
      rest.every((node, index) => index === 0 || rest[index - 1].firstSeenAt <= node.firstSeenAt),
    ).toBe(true);
    expect(
      passport.edges.every(
        (edge, index) => index === 0 || passport.edges[index - 1].firstSeenAt <= edge.firstSeenAt,
      ),
    ).toBe(true);
    expect(passport.territories.map((territory) => territory.id)).toEqual(
      passport.territories.map((_territory, index) => index),
    );
    expect(scattered.length).toBeLessThanOrEqual(1);
    expect(scattered.every((territory) => territory === passport.territories.at(-1))).toBe(true);
  });

  it.each(FIXTURES)("%s respects the edge caps", (_, passport) => {
    const degree = new Uint32Array(passport.nodes.length);

    for (const edge of passport.edges) {
      degree[edge.source] += 1;
      degree[edge.target] += 1;
    }

    expect(passport.edges.length).toBeLessThanOrEqual(MAX_EDGES);
    expect(Math.max(...degree)).toBeLessThanOrEqual(MAX_EDGES_PER_NODE);
    expect(passport.edges.every((edge) => edge.source !== edge.target)).toBe(true);
  });

  it.each(FIXTURES)("%s is eligible and keeps the readout consistent", (_, passport) => {
    const people = passport.nodes.filter((node) => node.type === "person" && node.band !== "self");
    const chapters = Object.values(passport.chapters).filter((chapter) => chapter !== null);

    expect(passport.nodes.length).toBeGreaterThanOrEqual(40);
    expect(chapters.length).toBeGreaterThan(0);
    expect(passport.readout.people).toBe(people.length);
    expect(passport.readout.things).toBe(passport.nodes.length - 1 - people.length);
    expect(passport.readout.circleJoinedAt).toHaveLength(passport.readout.circles);
    expect([...passport.readout.circleJoinedAt].sort((left, right) => left - right)).toEqual(
      passport.readout.circleJoinedAt,
    );
    expect(passport.timeline.startAt).toBeLessThanOrEqual(passport.bearer.joinedAt);
  });

  it("sizes the presets as specified", () => {
    expect(fixture("thin").nodes).toHaveLength(42);
    expect(fixture("thin").chapters).toMatchObject({ people: null, territory: null });
    expect(fixture("thin").chapters.decisions).not.toBeNull();
    expect(fixture("typical").nodes).toHaveLength(600);
    expect(fixture("typical").edges.length).toBeGreaterThan(2000);
    expect(fixture("large").nodes).toHaveLength(4000);
    expect(fixture("large").edges.length).toBeGreaterThan(5000);
    expect(fixture("noPhoto").bearer.avatar).toBeNull();
    expect(fixture("noPhoto").nodes.every((node) => node.avatar === null)).toBe(true);
  });

  it("links chapter people to their person nodes or to nothing", () => {
    const { chapters, nodes } = fixture("typical");
    const people = chapters.people ?? [];

    expect(people.some((person) => person.node === null)).toBe(true);
    expect(
      people
        .filter((person) => person.node !== null)
        .every((person) => nodes[person.node ?? 0].memberId === person.memberId),
    ).toBe(true);
  });

  it("names only cluster territories in the territory chapter", () => {
    const { chapters, territories } = fixture("typical");

    expect((chapters.territory ?? []).every((id) => territories[id].kind === "cluster")).toBe(true);
  });

  it("emits dense Monday weeks whose totals match the decisions chapter", () => {
    const {
      chapters: { decisions },
      timeline,
    } = fixture("typical");
    const weekly = decisions?.weekly ?? [];

    expect(weekly[0].weekStart).toBe(mondayOf(timeline.startAt));
    expect(weekly.at(-1)?.weekStart).toBe(mondayOf(timeline.endAt));
    expect(
      weekly.every(
        (week, index) => index === 0 || week.weekStart - weekly[index - 1].weekStart === WEEK_MS,
      ),
    ).toBe(true);
    expect(weekly.reduce((sum, week) => sum + week.shaped, 0)).toBe(decisions?.shaped);
  });
});
