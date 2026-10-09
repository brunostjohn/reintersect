import type { Passport } from "@reintersect/effect/types/passport";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { BAND_MINE, BAND_SELF, NODE_TYPES, PERSON_TYPE_INDEX } from "./constants";
import { hidePeople, publicScene, toScene } from "./scene";
import { readoutAt } from "./series";

const WEEK_ONE = Date.UTC(2026, 0, 5);

const node = (overrides: Partial<Passport["nodes"][number]>): Passport["nodes"][number] => ({
  id: "node",
  name: "Node",
  type: "project",
  band: "mine",
  angle: 0,
  radius: 0.3,
  span: 0.1,
  salience: 0.5,
  territory: 0,
  firstSeenAt: WEEK_ONE,
  memberId: null,
  avatar: null,
  ...overrides,
});

const MINI: Passport = {
  bearer: {
    memberId: "member-bruno",
    name: "Bruno St John",
    firstName: "Bruno",
    avatar: { image: "avatars/bruno.png", imageTransformedAt: WEEK_ONE },
    joinedAt: WEEK_ONE,
    workspace: {
      name: "Northwind",
      logo: { image: "logos/northwind.png", imageTransformedAt: null },
    },
  },
  timeline: { startAt: WEEK_ONE + 3_600_000, endAt: WEEK_ONE + 15 * 86_400_000 },
  readout: {
    circles: 2,
    circleJoinedAt: [WEEK_ONE, WEEK_ONE + 8 * 86_400_000],
    people: 1,
    things: 2,
  },
  territories: [
    {
      id: 0,
      kind: "cluster",
      name: "Billing",
      angleStart: -1.1781,
      angleEnd: -0.3927,
      size: 1,
      affinity: 0.3,
    },
    { id: 1, kind: "cluster", name: "Atlas", angleStart: 0, angleEnd: 1, size: 2, affinity: 0.7 },
    {
      id: 2,
      kind: "scattered",
      name: "Lisbon",
      angleStart: 1.012,
      angleEnd: 5.8,
      size: 1,
      affinity: 0,
    },
  ],
  nodes: [
    node({
      id: "self",
      name: "Bruno St John",
      type: "person",
      band: "self",
      angle: -0.7854,
      radius: 0,
      span: 0,
      salience: 1,
      memberId: "member-bruno",
    }),
    node({ id: "atlas", name: "Atlas", angle: 0.5, territory: 1, salience: 0.9 }),
    node({
      id: "fabia",
      name: "Fabia",
      type: "person",
      band: "circles",
      angle: 0.2,
      radius: 0.5,
      territory: 1,
      firstSeenAt: WEEK_ONE + 9 * 86_400_000,
      memberId: "member-fabia",
    }),
    node({
      id: "lisbon",
      name: "Lisbon",
      type: "place",
      band: "unexplored",
      angle: 3,
      radius: 0.8,
      span: 0.01,
      territory: 2,
      firstSeenAt: WEEK_ONE - 86_400_000,
    }),
  ],
  edges: [
    { source: 0, target: 1, relation: "works_on", firstSeenAt: WEEK_ONE },
    { source: 1, target: 2, relation: "owns", firstSeenAt: WEEK_ONE + 9 * 86_400_000 },
    { source: 2, target: 1, relation: "reviewed", firstSeenAt: WEEK_ONE + 10 * 86_400_000 },
  ],
  chapters: {
    people: [
      {
        memberId: "member-fabia",
        node: 2,
        name: "Fabia",
        avatar: null,
        score: 9,
        sharedConversations: 4,
        sharedDecisions: 1,
        sharedCalls: 1,
        directMessages: 20,
      },
      {
        memberId: "member-away",
        node: null,
        name: "Noor Haddad",
        avatar: null,
        score: 3,
        sharedConversations: 2,
        sharedDecisions: 0,
        sharedCalls: 0,
        directMessages: 4,
      },
    ],
    territory: [1],
    decisions: {
      shaped: 3,
      owned: 2,
      kept: 1,
      weekly: [
        { weekStart: WEEK_ONE, shaped: 1, owned: 2, kept: 0 },
        { weekStart: WEEK_ONE + 7 * 86_400_000, shaped: 0, owned: 0, kept: 1 },
        { weekStart: WEEK_ONE + 14 * 86_400_000, shaped: 2, owned: 0, kept: 0 },
      ],
    },
  },
};

describe("toScene", () => {
  const scene = toScene(MINI);

  it("indexes typed node arrays and names territories", () => {
    expect(scene.count).toBe(4);
    expect(scene.selfIndex).toBe(0);
    expect(scene.band[0]).toBe(BAND_SELF);
    expect(scene.band[1]).toBe(BAND_MINE);
    expect(NODE_TYPES[scene.type[3]]).toBe("place");
    expect(scene.world.x).toHaveLength(scene.count);
    expect(scene.territories[1]).toEqual({ id: 1, name: "Atlas" });
  });

  it("builds a symmetric adjacency with edge back-references", () => {
    const { offsets, neighbours, edgeOf } = scene.adjacency;
    const around = (index: number) => [...neighbours.subarray(offsets[index], offsets[index + 1])];

    expect(offsets[scene.count]).toBe(2 * scene.edges.count);
    expect(around(1).sort()).toEqual([0, 2, 2]);
    expect(around(2)).toEqual([1, 1]);
    expect([...edgeOf.subarray(offsets[2], offsets[2 + 1])]).toEqual([1, 2]);
  });

  it("keeps every chapter person and leaves off-map people without a node", () => {
    expect(scene.chapters.people?.people.map((person) => person.node)).toEqual([2, null]);
  });

  it("builds territory and decision series on Monday weeks", () => {
    expect([...scene.weeks].map((week) => new Date(week).getUTCDay())).toEqual([1, 1, 1]);
    expect(scene.chapters.territory).toEqual({ ids: [1] });
    expect([...(scene.chapters.decisions?.weekly.shaped ?? [])]).toEqual([1, 1, 3]);
    expect([...(scene.chapters.decisions?.weekly.kept ?? [])]).toEqual([0, 1, 1]);
  });

  it("keeps avatar images as urls without a srcset by default", () => {
    expect(scene.bearer.avatar).toEqual({ url: "avatars/bruno.png", srcset: undefined });
    expect(scene.bearer.workspaceLogo).toEqual({ url: "logos/northwind.png", srcset: undefined });
  });

  it("resolves every avatar through the given resolver", () => {
    const resolved = toScene(MINI, (avatar) => ({
      url: `cdn/${avatar?.image ?? "none"}`,
      srcset: undefined,
    }));

    expect(resolved.bearer.avatar?.url).toBe("cdn/avatars/bruno.png");
    expect(resolved.bearer.workspaceLogo?.url).toBe("cdn/logos/northwind.png");
    expect(resolved.chapters.people?.people.map((person) => person.avatar?.url)).toEqual([
      "cdn/none",
      "cdn/none",
    ]);
  });

  it("counts circles, people and things over time", () => {
    expect(readoutAt(scene, WEEK_ONE - 1)).toEqual({ circles: 0, people: 0, things: 1 });
    expect(readoutAt(scene, WEEK_ONE)).toEqual({ circles: 1, people: 0, things: 2 });
    expect(readoutAt(scene, scene.endMs)).toEqual(scene.readout);
  });
});

describe("hidePeople", () => {
  it("blanks other people's names and photos and keeps yours and every other name", () => {
    const hidden = hidePeople(
      toScene({
        ...MINI,
        chapters: {
          ...MINI.chapters,
          people:
            MINI.chapters.people === null
              ? null
              : Array.map(MINI.chapters.people, (person) => ({
                  ...person,
                  avatar: { image: "avatars/fabia.png", imageTransformedAt: null },
                })),
        },
      }),
    );

    expect(hidden.names).toEqual(["Bruno St John", "Atlas", "", "Lisbon"]);
    expect(
      hidden.chapters.people?.people.map(({ memberId, name, avatar }) => ({
        memberId,
        name,
        avatar,
      })),
    ).toEqual([
      { memberId: "member-fabia", name: "", avatar: null },
      { memberId: "member-away", name: "", avatar: null },
    ]);
  });
});

describe("publicScene", () => {
  const scene = toScene(MINI);

  it("blanks every name but yours, every territory and every relation without people", () => {
    const shown = publicScene(scene, { showPeople: false });

    expect(shown.names).toEqual(["Bruno St John", "", "", ""]);
    expect(shown.territories).toEqual([
      { id: 0, name: "" },
      { id: 1, name: "" },
      { id: 2, name: "" },
    ]);
    expect(shown.edges.relation).toEqual(["", "", ""]);
    expect(shown.edges.source).toBe(scene.edges.source);
    expect(shown.world).toBe(scene.world);
  });

  it("keeps people's names when people are shown and still blanks everything else", () => {
    expect(publicScene(scene, { showPeople: true }).names).toEqual([
      "Bruno St John",
      "",
      "Fabia",
      "",
    ]);
  });

  it("keeps no name when the scene has no self node", () => {
    const selfless = { ...scene, band: scene.band.map(() => BAND_MINE) };

    expect(publicScene(selfless, { showPeople: false }).names).toEqual(["", "", "", ""]);
  });

  it("composes with hidePeople to leave only your name and no chapter people", () => {
    const shown = publicScene(hidePeople(scene), { showPeople: false });

    expect(shown.names).toEqual(["Bruno St John", "", "", ""]);
    expect(shown.chapters.people?.people.map(({ name }) => name)).toEqual(["", ""]);
  });

  it.each([false, true])(
    "leaks no entity or territory name from a fixture (people %s)",
    (showPeople) => {
      const raw = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));
      const shown = publicScene(raw, { showPeople });
      const named = Array.filter(
        Array.range(0, raw.count - 1),
        (index) => index !== raw.selfIndex && shown.names[index].length > 0,
      );

      expect(shown.names[raw.selfIndex]).toBe(raw.bearer.name);
      expect(Array.every(shown.territories, ({ name }) => name === "")).toBe(true);
      expect(Array.every(shown.edges.relation, (relation) => relation === "")).toBe(true);
      expect(Array.every(named, (index) => raw.type[index] === PERSON_TYPE_INDEX)).toBe(true);
      expect(named.length > 0).toBe(showPeople);
    },
  );
});

describe("toScene with fixtures", () => {
  it.each(Object.entries(PASSPORT_FIXTURES))(
    "%s lands its totals and keeps chapters",
    (name, options) => {
      const passport = makePassportFixture(options);
      const fixtureScene = toScene(passport);

      expect(readoutAt(fixtureScene, fixtureScene.endMs), name).toEqual(fixtureScene.readout);
      expect(fixtureScene.chapters.people?.people.length ?? 0).toBe(
        passport.chapters.people?.length ?? 0,
      );
      expect(fixtureScene.chapters.territory?.ids ?? null).toEqual(passport.chapters.territory);
      expect(fixtureScene.chapters.decisions?.weekly.kept.at(-1) ?? 0).toBe(
        passport.chapters.decisions?.kept ?? 0,
      );
    },
  );

  it("drops chapters that are empty upstream", () => {
    const thin = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));

    expect(thin.chapters.people).toBeNull();
    expect(thin.chapters.territory).toBeNull();
    expect(thin.chapters.decisions).not.toBeNull();
  });
});
