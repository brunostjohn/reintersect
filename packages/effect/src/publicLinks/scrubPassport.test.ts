import type { Passport, PassportNode } from "#types/passport";
import { Array, Either, HashSet, Order, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { PASSPORT_SHARE_NAMES, passportShareFixture } from "#testFixtures/passport";
import { PassportSchema } from "#types/passport";
import { hidePassportPeople, PUBLIC_PASSPORT_NODE_LIMIT, scrubPassport } from "./scrubPassport";

const BEARER_ID = "member_bearer_x7";

const MEMBER_ID = "member_mina_q2";

const SALT = "snapshot-salt";

const passport = passportShareFixture({ bearerMemberId: BEARER_ID, memberId: MEMBER_ID });

const ORIGINAL_NODE_IDS = passport.nodes.map(({ id }) => id);

const ALIAS = "Kestrel Codename";

const withLeakyExtras = {
  ...passport,
  nodes: Array.map(passport.nodes, (node) => ({
    ...node,
    aliases: [ALIAS],
    key: `entity:${node.name}`,
  })),
};

const wire = (showPeople: boolean, salt = SALT) =>
  JSON.stringify(
    Schema.encodeSync(PassportSchema)(scrubPassport(withLeakyExtras, { showPeople, salt })),
  );

const ENTITY_NAMES = [
  PASSPORT_SHARE_NAMES.entity,
  PASSPORT_SHARE_NAMES.secondEntity,
  PASSPORT_SHARE_NAMES.outsider,
  PASSPORT_SHARE_NAMES.territory,
  PASSPORT_SHARE_NAMES.secondTerritory,
  PASSPORT_SHARE_NAMES.relation,
  ALIAS,
];

describe("scrubPassport", () => {
  it.each([false, true])("still decodes as a Passport with showPeople %s", (showPeople) => {
    const decoded = Schema.decodeUnknownEither(PassportSchema)(JSON.parse(wire(showPeople)));

    expect(Either.isRight(decoded)).toBe(true);
  });

  it.each([false, true])(
    "never leaks an entity, outsider, territory, relation or alias name with showPeople %s",
    (showPeople) => {
      const json = wire(showPeople);

      for (const name of ENTITY_NAMES) expect(json).not.toContain(name);
      expect(json).not.toContain("aliases");
      expect(json).not.toContain("entity:");
    },
  );

  it.each([false, true])(
    "replaces every node id with an opaque id (showPeople %s)",
    (showPeople) => {
      const scrubbed = scrubPassport(passport, { showPeople, salt: SALT });
      const json = wire(showPeople);

      expect(scrubbed.nodes.map(({ id }) => id)).toEqual(["n0", "n1", "n2", "n3", "n4"]);
      for (const id of ORIGINAL_NODE_IDS) expect(json).not.toContain(id);
    },
  );

  it("hides people's names, photos and member ids without showPeople", () => {
    const scrubbed = scrubPassport(passport, { showPeople: false, salt: SALT });
    const json = wire(false);
    const [person] = scrubbed.chapters.people ?? [];
    const [, , memberNode] = scrubbed.nodes;

    expect(json).not.toContain(PASSPORT_SHARE_NAMES.member);
    expect(json).not.toContain("Mina");
    expect(json).not.toContain(MEMBER_ID);
    expect(json).not.toContain("userProfiles/mina.png");
    expect(person).toMatchObject({ name: "", avatar: null, sharedConversations: 3 });
    expect(memberNode).toMatchObject({ name: "", avatar: null });
    expect(memberNode?.memberId).toBe(person?.memberId);
    expect(person?.memberId).toMatch(/^f[0-9a-z]+$/);
  });

  it("salts the face seeds per snapshot", () => {
    const first = scrubPassport(passport, { showPeople: false, salt: SALT });
    const second = scrubPassport(passport, { showPeople: false, salt: "another-salt" });

    expect(first.nodes[2]?.memberId).not.toBe(second.nodes[2]?.memberId);
    expect(scrubPassport(passport, { showPeople: false, salt: SALT })).toEqual(first);
  });

  it("keeps people's names, photos and member ids with showPeople, but not outsiders", () => {
    const scrubbed = scrubPassport(passport, { showPeople: true, salt: SALT });
    const [person] = scrubbed.chapters.people ?? [];

    expect(person).toMatchObject({
      memberId: MEMBER_ID,
      name: PASSPORT_SHARE_NAMES.member,
      avatar: { image: "userProfiles/mina.png", imageTransformedAt: null },
    });
    expect(scrubbed.nodes[2]).toMatchObject({
      name: PASSPORT_SHARE_NAMES.member,
      memberId: MEMBER_ID,
      avatar: { image: "userProfiles/mina.png", imageTransformedAt: null },
    });
    expect(scrubbed.nodes[3]).toMatchObject({ name: "", memberId: null, avatar: null });
  });

  it.each([false, true])(
    "keeps the bearer, workspace, layout, counts and edges (showPeople %s)",
    (showPeople) => {
      const scrubbed = scrubPassport(passport, { showPeople, salt: SALT });

      expect(scrubbed.bearer).toEqual(passport.bearer);
      expect(scrubbed.nodes[0]).toMatchObject({
        name: PASSPORT_SHARE_NAMES.bearer,
        memberId: BEARER_ID,
        avatar: passport.bearer.avatar,
      });
      expect(scrubbed.readout).toEqual(passport.readout);
      expect(scrubbed.timeline).toEqual(passport.timeline);
      expect(scrubbed.chapters.territory).toEqual(passport.chapters.territory);
      expect(scrubbed.chapters.decisions).toEqual(passport.chapters.decisions);
      expect(
        scrubbed.nodes.map(({ type, band, angle, radius, territory, firstSeenAt }) => ({
          type,
          band,
          angle,
          radius,
          territory,
          firstSeenAt,
        })),
      ).toEqual(
        passport.nodes.map(({ type, band, angle, radius, territory, firstSeenAt }) => ({
          type,
          band,
          angle,
          radius,
          territory,
          firstSeenAt,
        })),
      );
      expect(scrubbed.edges.map(({ source, target }) => [source, target])).toEqual([
        [0, 1],
        [1, 4],
        [0, 2],
      ]);
      expect(scrubbed.territories.map(({ name, size }) => ({ name, size }))).toEqual([
        { name: "", size: 3 },
        { name: "", size: 2 },
      ]);
    },
  );
});

const DEPARTED_ID = "member_departed_k4";

const withDepartedOutsider = {
  ...passport,
  nodes: Array.map(passport.nodes, (node, index) =>
    index === 3 ? { ...node, memberId: DEPARTED_ID } : node,
  ),
} satisfies Passport;

describe("hidePassportPeople", () => {
  const shown = scrubPassport(withDepartedOutsider, { showPeople: true, salt: SALT });

  it("anonymises everyone outside the shown members, node and chapter row alike", () => {
    const hidden = hidePassportPeople(shown, { salt: SALT, shownMemberIds: HashSet.empty() });
    const [person] = hidden.chapters.people ?? [];
    const [self, , memberNode, outsiderNode] = hidden.nodes;
    const json = JSON.stringify(hidden);

    expect(memberNode).toMatchObject({ name: "", avatar: null });
    expect(memberNode?.memberId).toMatch(/^f[0-9a-z]+$/u);
    expect(person).toMatchObject({ name: "", avatar: null, memberId: memberNode?.memberId });
    expect(outsiderNode).toMatchObject({ name: "", avatar: null });
    expect(outsiderNode?.memberId).toMatch(/^f[0-9a-z]+$/u);
    expect(self).toMatchObject({ name: PASSPORT_SHARE_NAMES.bearer, memberId: BEARER_ID });
    for (const leaked of [MEMBER_ID, DEPARTED_ID, PASSPORT_SHARE_NAMES.member]) {
      expect(json).not.toContain(leaked);
    }
  });

  it("keeps active members and matches the seeds a hidden-people scrub would give", () => {
    const hidden = hidePassportPeople(shown, {
      salt: SALT,
      shownMemberIds: HashSet.make(MEMBER_ID),
    });
    const anonymous = scrubPassport(withDepartedOutsider, { showPeople: false, salt: SALT });

    expect(hidden.nodes[2]).toEqual(shown.nodes[2]);
    expect(hidden.chapters.people).toEqual(shown.chapters.people);
    expect(hidden.nodes[3]?.memberId).toBe(anonymous.nodes[3]?.memberId);
  });

  it("leaves already anonymous people and their seeds untouched", () => {
    const anonymous = scrubPassport(withDepartedOutsider, { showPeople: false, salt: SALT });
    const once = hidePassportPeople(shown, { salt: SALT, shownMemberIds: HashSet.empty() });

    expect(hidePassportPeople(anonymous, { salt: SALT, shownMemberIds: HashSet.empty() })).toEqual(
      anonymous,
    );
    expect(hidePassportPeople(once, { salt: SALT, shownMemberIds: HashSet.empty() })).toEqual(once);
  });
});

const fillerNode = (index: number, band: PassportNode["band"], salience: number) =>
  ({
    id: `filler${index}`,
    name: `Filler ${index}`,
    type: "project",
    band,
    angle: 0,
    radius: 0.9,
    span: 0.01,
    salience,
    territory: 1,
    firstSeenAt: index,
    memberId: null,
    avatar: null,
  }) satisfies PassportNode;

const OVERFLOW = 25;

const TOP_FILLER = 999;

const crowded = {
  ...passport,
  nodes: [
    ...passport.nodes,
    ...Array.makeBy(PUBLIC_PASSPORT_NODE_LIMIT - passport.nodes.length + OVERFLOW, (index) =>
      fillerNode(index, "unexplored", (index % 1000) / 1000),
    ),
  ],
  edges: [
    ...passport.edges,
    { source: 2, target: passport.nodes.length, relation: "low", firstSeenAt: 0 },
    { source: 2, target: passport.nodes.length + TOP_FILLER, relation: "top", firstSeenAt: 1 },
  ],
} satisfies Passport;

describe("scrubPassport node cap", () => {
  const scrubbed = scrubPassport(crowded, { showPeople: true, salt: SALT });

  it("keeps the bearer, their own and circle nodes, and the most salient unexplored ones", () => {
    const fillers = scrubbed.nodes.slice(passport.nodes.length);
    const seenAt = Array.map(fillers, ({ firstSeenAt }) => firstSeenAt);

    expect(scrubbed.nodes).toHaveLength(PUBLIC_PASSPORT_NODE_LIMIT);
    expect(scrubbed.nodes.slice(0, passport.nodes.length).map(({ band }) => band)).toEqual([
      "self",
      "mine",
      "mine",
      "circles",
      "unexplored",
    ]);
    expect(fillers.every(({ salience }) => salience >= 5 / 1000)).toBe(true);
    expect(seenAt).toEqual(Array.sort(seenAt, Order.number));
  });

  it("drops edges to dropped nodes and renumbers the rest", () => {
    const top = scrubbed.edges.at(-1);

    expect(scrubbed.edges).toHaveLength(passport.edges.length + 1);
    expect(top?.source).toBe(2);
    expect(scrubbed.nodes[top?.target ?? 0]?.firstSeenAt).toBe(TOP_FILLER);
    expect(scrubbed.chapters.people?.[0]?.node).toBe(2);
  });
});
