import type {
  CircleKey,
  CircleVisibility,
  CorpusCircle,
  CorpusPair,
  CorpusPeople,
  MemberRole,
  PairKey,
  Prng,
} from "#evals/stories/corpus/types";
import { Array, Option, pipe } from "effect";

export const STORIES_ORGANIZATION_ID = "org-fernhill";

export const MEMBER_COUNT = 30;

const ROLE_SLOTS: ReadonlyArray<MemberRole> = [
  "ceo",
  "cto",
  "product",
  "salesLead",
  "finance",
  "people",
  ...Array.replicate("eng" as const, 10),
  ...Array.replicate("design" as const, 3),
  ...Array.replicate("pm" as const, 2),
  ...Array.replicate("sales" as const, 3),
  ...Array.replicate("support" as const, 3),
  "ops",
  "marketing",
  "marketing",
];

const FIRST_NAMES = [
  "Maya",
  "Tomás",
  "Priya",
  "Jonas",
  "Amara",
  "Lena",
  "Ravi",
  "Sofia",
  "Kenji",
  "Noor",
  "Elliot",
  "Ines",
  "Mateo",
  "Hana",
  "Oskar",
  "Zara",
  "Felix",
  "Aisha",
  "Leo",
  "Marta",
  "Diego",
  "Yuki",
  "Sami",
  "Clara",
  "Arjun",
  "Freya",
  "Malik",
  "Elena",
  "Theo",
  "Ruth",
  "Idris",
  "Nadia",
  "Pablo",
  "Greta",
] as const;

const LAST_NAMES = [
  "Okafor",
  "Lindqvist",
  "Ferreira",
  "Nakamura",
  "Haddad",
  "Novak",
  "Brennan",
  "Castillo",
  "Iyer",
  "Weber",
  "Mensah",
  "Rossi",
  "Kowalski",
  "Dubois",
  "Sato",
  "Abiodun",
  "Moreau",
  "Jansen",
  "Kaur",
  "Silva",
  "Petrov",
  "Hughes",
  "Andersen",
  "Ortiz",
  "Kim",
  "Barros",
  "Fischer",
  "Quinn",
  "Varga",
  "Tanaka",
  "Osei",
  "Laurent",
] as const;

const GUEST_NAMES = ["Dana Whitfield", "Marcus Hale", "Priscilla Tan", "Owen Garrity"] as const;

const ACME_COMPANY = "Acme Logistics";

interface CircleSpec {
  readonly key: CircleKey;
  readonly name: string;
  readonly visibility: CircleVisibility;
  readonly connected: boolean;
  readonly readerSlots: Option.Option<ReadonlyArray<number>>;
  readonly guests: boolean;
}

const CIRCLE_SPECS: ReadonlyArray<CircleSpec> = [
  {
    key: "eng",
    name: "Engineering",
    visibility: "public",
    connected: false,
    readerSlots: Option.none(),
    guests: false,
  },
  {
    key: "product",
    name: "Product",
    visibility: "public",
    connected: false,
    readerSlots: Option.none(),
    guests: false,
  },
  {
    key: "gtm",
    name: "Go to market",
    visibility: "public",
    connected: false,
    readerSlots: Option.none(),
    guests: false,
  },
  {
    key: "general",
    name: "General",
    visibility: "public",
    connected: false,
    readerSlots: Option.none(),
    guests: false,
  },
  {
    key: "support",
    name: "Support",
    visibility: "public",
    connected: false,
    readerSlots: Option.none(),
    guests: false,
  },
  {
    key: "leadership",
    name: "Leadership",
    visibility: "private",
    connected: false,
    readerSlots: Option.some([0, 1, 2, 3, 4]),
    guests: false,
  },
  {
    key: "hiring",
    name: "Hiring panel",
    visibility: "private",
    connected: false,
    readerSlots: Option.some([1, 5, 6, 7]),
    guests: false,
  },
  {
    key: "acme",
    name: "Acme pilot room",
    visibility: "public",
    connected: true,
    readerSlots: Option.none(),
    guests: true,
  },
];

const PAIR_SLOTS: ReadonlyArray<readonly [PairKey, number, number]> = [
  ["p1", 0, 1],
  ["p2", 1, 3],
  ["p3", 8, 9],
  ["p4", 16, 19],
  ["p5", 4, 10],
  ["p6", 5, 27],
];

export const memberIdOf = (slot: number) => `m${String(slot + 1).padStart(2, "0")}`;

export const circleIdOf = (key: CircleKey) => `c-${key}`;

export const corpusPersonId = (memberId: string) => `person-${memberId}`;

const ALL_SLOTS = Array.range(0, MEMBER_COUNT - 1);

export const buildPeople = (prng: Prng): CorpusPeople => {
  const firstNames = prng.shuffle(FIRST_NAMES);
  const lastNames = prng.shuffle(LAST_NAMES);
  const guestNames = prng.shuffle(GUEST_NAMES);

  const members = Array.map(ALL_SLOTS, (slot) => ({
    id: memberIdOf(slot),
    name: `${Array.unsafeGet(firstNames, slot)} ${Array.unsafeGet(lastNames, slot)}`,
    role: Array.unsafeGet(ROLE_SLOTS, slot),
  }));
  const guests = Array.map(Array.take(guestNames, 3), (name, index) => ({
    id: `g-acme-${index + 1}`,
    name,
    company: ACME_COMPANY,
  }));

  const circles = Array.map(
    CIRCLE_SPECS,
    (spec): CorpusCircle => ({
      id: circleIdOf(spec.key),
      key: spec.key,
      name: spec.name,
      visibility: spec.visibility,
      connected: spec.connected,
      memberIds: Array.map(
        Option.getOrElse(spec.readerSlots, () => ALL_SLOTS),
        memberIdOf,
      ),
      guestIds: spec.guests ? Array.map(guests, ({ id }) => id) : [],
    }),
  );
  const pairs = Array.map(
    PAIR_SLOTS,
    ([key, low, high]): CorpusPair => ({
      key,
      memberAId: memberIdOf(low),
      memberBId: memberIdOf(high),
    }),
  );

  return { members, guests, circles, pairs };
};

export const circleByKey = (people: CorpusPeople, key: CircleKey) =>
  pipe(
    Array.findFirst(people.circles, (circle) => circle.key === key),
    Option.getOrThrowWith(() => new Error(`Unknown corpus circle ${key}`)),
  );

export const pairByKey = (people: CorpusPeople, key: PairKey) =>
  pipe(
    Array.findFirst(people.pairs, (pair) => pair.key === key),
    Option.getOrThrowWith(() => new Error(`Unknown corpus pair ${key}`)),
  );

export const isPairKey = (key: CircleKey | PairKey): key is PairKey =>
  Array.some(PAIR_SLOTS, ([pairKey]) => pairKey === key);

export const ungatedCircleIds = (people: CorpusPeople) =>
  Array.filterMap(people.circles, (circle) =>
    Option.liftPredicate(circle.id, () => circle.visibility === "public" && !circle.connected),
  );
