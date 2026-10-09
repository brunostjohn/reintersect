import type { Passport, PassportNode } from "@reintersect/effect/types/passport";
import type { FixtureRandom, PassportFixtureOptions } from "./types";
import { scrubPassport } from "@reintersect/effect/publicLinks";
import { Array, Order } from "effect";
import { WEEK_MS } from "#model/constants.ts";
import { makeChapters } from "./chapterFixtures";
import { makeEdges } from "./edgeFixtures";
import { WORKSPACES } from "./fixtureWords";
import { layoutFixture } from "./layoutFixtures";
import { makeNodeDrafts, personName } from "./nodeFixtures";
import { fixtureId, makeRandom, round4 } from "./randomFixtures";

const PASSPORT_FIXTURE_END_AT = Date.UTC(2026, 9, 5, 12);

const AVATAR_STAMP = Date.UTC(2026, 0, 6);

const HOUR_MS = 3_600_000;

const SCATTERED_MIN_NODES = 60;

const PUBLIC_FIXTURE_SALT = "passport-fixture";

const TYPICAL: PassportFixtureOptions = {
  seed: 7,
  nodes: 600,
  edges: 2400,
  people: 80,
  territories: 9,
  weeks: 78,
  circles: 8,
  photos: true,
  longNames: false,
  chapters: { people: true, territory: true, decisions: true },
};

export const PASSPORT_FIXTURES = {
  thin: {
    ...TYPICAL,
    seed: 11,
    nodes: 42,
    edges: 60,
    people: 6,
    territories: 3,
    weeks: 20,
    circles: 2,
    chapters: { people: false, territory: false, decisions: true },
  },
  small: { ...TYPICAL, seed: 23, nodes: 120, edges: 360, people: 18, territories: 5, weeks: 40 },
  typical: TYPICAL,
  large: {
    ...TYPICAL,
    seed: 41,
    nodes: 4000,
    edges: 6000,
    people: 400,
    territories: 14,
    weeks: 156,
    circles: 14,
  },
  huge: {
    ...TYPICAL,
    seed: 53,
    nodes: 12_000,
    edges: 6000,
    people: 1200,
    territories: 14,
    weeks: 208,
    circles: 20,
  },
  noPhoto: { ...TYPICAL, seed: 67, photos: false },
  longNames: { ...TYPICAL, seed: 79, nodes: 240, edges: 900, people: 40, longNames: true },
} satisfies Record<string, PassportFixtureOptions>;

export type PassportFixtureName = keyof typeof PASSPORT_FIXTURES;

const NODE_ORDER = Order.combineAll([
  Order.mapInput(Order.number, (node: PassportNode) => node.firstSeenAt),
  Order.reverse(Order.mapInput(Order.number, (node: PassportNode) => node.salience)),
  Order.mapInput(Order.string, (node: PassportNode) => node.id),
]);

interface BearerOptions {
  readonly options: PassportFixtureOptions;
  readonly random: FixtureRandom;
  readonly joinedAt: number;
}

const makeBearer = ({ options, random, joinedAt }: BearerOptions) => {
  const memberId = `member-${options.seed}-bearer`;
  const name = personName(random, options.longNames);
  const logo = { image: "logos/fixture/workspace.png", imageTransformedAt: null };

  return {
    memberId,
    name,
    firstName: name.split(" ")[0],
    avatar: options.photos
      ? { image: `avatars/fixture/${memberId}.png`, imageTransformedAt: AVATAR_STAMP }
      : null,
    joinedAt,
    workspace: { name: random.pick(WORKSPACES), logo: options.photos ? logo : null },
  };
};

export const makePassportFixture = (options: PassportFixtureOptions): Passport => {
  const random = makeRandom(options.seed);
  const endAt = PASSPORT_FIXTURE_END_AT;
  const importStartAt = endAt - options.weeks * WEEK_MS;
  const joinedAt = importStartAt + Math.round(options.weeks * 0.15) * WEEK_MS + 9 * HOUR_MS;
  const bearer = makeBearer({ options, random, joinedAt });

  const slots = options.territories + (options.nodes >= SCATTERED_MIN_NODES ? 1 : 0);
  const raw = makeNodeDrafts({
    options,
    random,
    timeline: { importStartAt, joinedAt, endAt },
    slots,
  });
  const peak = Math.max(...raw.map((draft) => draft.salience));
  const layout = layoutFixture({
    drafts: raw.map((draft) => ({ ...draft, salience: round4(draft.salience / peak) })),
    scatteredSlot: slots > options.territories ? slots - 1 : null,
    random,
  });

  const others = Array.sort(layout.nodes, NODE_ORDER);
  const self: PassportNode = {
    id: fixtureId(options.seed, 0),
    name: bearer.name,
    type: "person",
    band: "self",
    angle: layout.selfAngle,
    radius: 0,
    span: 0,
    salience: 1,
    territory: 0,
    firstSeenAt: joinedAt,
    memberId: bearer.memberId,
    avatar: bearer.avatar,
  };
  const nodes = [self, ...others] as const;
  const startAt = Math.min(
    joinedAt,
    ...others.filter((node) => node.band === "mine").map((node) => node.firstSeenAt),
  );
  const circleJoinedAt = [
    ...Float64Array.from({ length: options.circles }, (_, index) =>
      index === 0 ? joinedAt + HOUR_MS : Math.round(joinedAt + (endAt - joinedAt) * random.next()),
    ).sort(),
  ];

  return {
    bearer,
    timeline: { startAt, endAt },
    readout: {
      circles: options.circles,
      circleJoinedAt,
      people: others.filter((node) => node.type === "person").length,
      things: others.filter((node) => node.type !== "person").length,
    },
    territories: layout.territories,
    nodes,
    edges: makeEdges({ nodes, target: options.edges, random, endAt }),
    chapters: makeChapters({
      options,
      random,
      nodes,
      territories: layout.territories,
      joinedAt,
      startAt,
      endAt,
    }),
  };
};

export const makePublicPassportFixture = (options: PassportFixtureOptions, showPeople: boolean) =>
  scrubPassport(makePassportFixture(options), { showPeople, salt: PUBLIC_FIXTURE_SALT });
