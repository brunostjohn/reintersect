import type { PassportBand, PassportNodeType } from "#types.ts";
import type { FixtureRandom, FixtureTimeline, PassportFixtureOptions } from "./types";
import {
  CODENAMES,
  DOCUMENT_SUFFIXES,
  FIRST_NAMES,
  LAST_NAMES,
  LONG_FIRST_NAMES,
  LONG_LAST_NAMES,
  LONG_TAILS,
  NOUNS,
  ORGANISATION_SUFFIXES,
  ORGANISATIONS,
  OTHER_WORDS,
  PLACES,
  PRODUCT_SUFFIXES,
  PROJECT_SUFFIXES,
  SYSTEM_SUFFIXES,
} from "./fixtureWords";
import { fixtureId } from "./randomFixtures";
import { seededShuffle } from "./seededRandom";

interface NodeDraftOptions {
  readonly options: PassportFixtureOptions;
  readonly random: FixtureRandom;
  readonly timeline: FixtureTimeline;
  readonly slots: number;
}

type DraftBand = Exclude<PassportBand, "self">;

const THING_TYPES: ReadonlyArray<readonly [PassportNodeType, number]> = [
  ["organisation", 0.15],
  ["system", 0.14],
  ["repository", 0.1],
  ["project", 0.2],
  ["product", 0.1],
  ["place", 0.08],
  ["document", 0.15],
  ["other", 0.08],
];

const AVATAR_STAMP = Date.UTC(2026, 0, 6);

export const personName = (random: FixtureRandom, long: boolean) =>
  long
    ? `${random.pick(LONG_FIRST_NAMES)} ${random.pick(LONG_LAST_NAMES)}`
    : `${random.pick(FIRST_NAMES)} ${random.pick(LAST_NAMES)}`;

const THING_NAMES: Record<
  Exclude<PassportNodeType, "person">,
  (random: FixtureRandom) => string
> = {
  organisation: (random) => `${random.pick(ORGANISATIONS)} ${random.pick(ORGANISATION_SUFFIXES)}`,
  system: (random) => `${random.pick(NOUNS)} ${random.pick(SYSTEM_SUFFIXES)}`,
  repository: (random) => `${random.pick(NOUNS)}-${random.pick(NOUNS)}`.toLowerCase(),
  project: (random) => `${random.pick(CODENAMES)} ${random.pick(PROJECT_SUFFIXES)}`,
  product: (random) => `${random.pick(CODENAMES)} ${random.pick(PRODUCT_SUFFIXES)}`,
  place: (random) => random.pick(PLACES),
  document: (random) => `${random.pick(NOUNS)} ${random.pick(DOCUMENT_SUFFIXES)}`,
  other: (random) => random.pick(OTHER_WORDS),
};

interface NodeNameOptions {
  readonly random: FixtureRandom;
  readonly type: PassportNodeType;
  readonly longNames: boolean;
}

const nodeName = ({ random, type, longNames }: NodeNameOptions) => {
  const long = longNames && random.chance(0.35);

  if (type === "person") return personName(random, long);

  const name = THING_NAMES[type](random);

  return long ? `${name} ${random.pick(LONG_TAILS)}` : name;
};

const slotWeights = (slots: number, scattered: boolean) =>
  Array.from({ length: slots }, (_, slot) =>
    scattered && slot === slots - 1
      ? ([slot, 0.25] as const)
      : ([slot, 1 / (slot + 1) ** 0.7] as const),
  );

interface BandOptions {
  readonly random: FixtureRandom;
  readonly intimacy: number;
  readonly person: boolean;
}

const bandFor = ({ random, intimacy, person }: BandOptions) => {
  const roll = random.next();
  const mine = 0.08 + 0.4 * intimacy + (person ? 0.1 : 0);

  if (roll < mine) return "mine" as const;
  if (roll < mine + 0.3) return "circles" as const;

  return "unexplored" as const;
};

interface FirstSeenOptions {
  readonly random: FixtureRandom;
  readonly band: DraftBand;
  readonly timeline: FixtureTimeline;
}

const firstSeenFor = ({ random, band, timeline }: FirstSeenOptions) => {
  const { importStartAt, joinedAt, endAt } = timeline;
  const roll = random.next();

  if (band === "mine") return Math.round(importStartAt + (endAt - importStartAt) * roll ** 1.8);
  if (band === "circles") return Math.round(importStartAt + (endAt - importStartAt) * roll ** 1.1);

  return Math.round(joinedAt + (endAt - joinedAt) * roll ** 0.6);
};

interface MemberOptions {
  readonly random: FixtureRandom;
  readonly options: PassportFixtureOptions;
  readonly index: number;
}

const memberOf = ({ random, options, index }: MemberOptions) => {
  if (!random.chance(0.75)) return { memberId: null, avatar: null };

  const memberId = `member-${options.seed}-${index}`;
  const photo = options.photos && random.chance(0.8);
  const imageTransformedAt = random.chance(0.5) ? AVATAR_STAMP : null;

  return {
    memberId,
    avatar: photo ? { image: `avatars/fixture/${memberId}.png`, imageTransformedAt } : null,
  };
};

export const makeNodeDrafts = ({ options, random, timeline, slots }: NodeDraftOptions) => {
  const scattered = slots > options.territories;
  const weights = slotWeights(slots, scattered);
  const things = Array.from({ length: options.nodes - 1 - options.people }, () =>
    random.pickWeighted(THING_TYPES),
  );
  const types = seededShuffle(
    [...Array.from({ length: options.people }, (): PassportNodeType => "person"), ...things],
    random.next,
  );

  return types.map((type, index) => {
    const slot = random.pickWeighted(weights);
    const person = type === "person";
    const intimacy = scattered && slot === slots - 1 ? 0.05 : Math.exp(-slot / 2);
    const band = bandFor({ random, intimacy, person });
    const member = person ? memberOf({ random, options, index }) : { memberId: null, avatar: null };

    return {
      id: fixtureId(options.seed, index + 1),
      name: nodeName({ random, type, longNames: options.longNames }),
      type,
      band,
      slot,
      salience: random.next() ** 3 * (band === "mine" ? 1.3 : 1) * (person ? 1.2 : 1),
      firstSeenAt: firstSeenFor({ random, band, timeline }),
      ...member,
      depth: random.next(),
      order: random.next(),
    };
  });
};
