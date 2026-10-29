import type { StoryGate } from "@reintersect/effect/schema";
import type { CoverageFacts } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  StoryAudience,
} from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, HashSet, Option, Record } from "effect";
import { covers, coversGate, filterCovered } from "./covers.ts";
import {
  ACCESS_TEST_TIMEOUT,
  CONNECTED_CIRCLE_ID,
  deactivateMember,
  EMPTY_CIRCLE_ID,
  EVERYONE_PRIVATE_CIRCLE_ID,
  EXTERNAL_CIRCLE_ID,
  PRIVATE_CHAT_ID,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  PUBLIC_POSTS_CIRCLE_ID,
  SOLO_CIRCLE_ID,
  seedAccessWorld,
} from "./testFixtures.ts";
import { Readers } from "./types.ts";

const members = (...memberIds: ReadonlyArray<string>) =>
  Readers.Members({ memberIds: HashSet.fromIterable(memberIds) });

const AUDIENCE_FACTS = {
  workspace: { audienceReaders: Readers.AllActiveMembers(), audienceSealed: false },
  circle: { audienceReaders: members("ada", "bo"), audienceSealed: false },
  externalCircle: { audienceReaders: members("ada", "bo"), audienceSealed: true },
  connectedCircle: { audienceReaders: members("ada", "bo"), audienceSealed: true },
  pair: { audienceReaders: members("ada", "bo"), audienceSealed: false },
  pairWithDeactivatedMember: { audienceReaders: members("ada"), audienceSealed: false },
  selfPairAsMember: { audienceReaders: members("ada"), audienceSealed: false },
  agentChat: { audienceReaders: members("ada", "bo", "cy"), audienceSealed: false },
  circleWithNoActiveMembers: { audienceReaders: members(), audienceSealed: false },
} satisfies Record.ReadonlyRecord<string, Omit<CoverageFacts, "gateReaders">>;

const GATE_READERS = {
  ungated: Option.none(),
  circleOfEveryone: Option.some(HashSet.make("ada", "bo", "cy")),
  circleOfAda: Option.some(HashSet.make("ada")),
  pair: Option.some(HashSet.make("ada", "bo")),
  agentChat: Option.some(HashSet.make("ada", "bo")),
  member: Option.some(HashSet.make("ada")),
  unreadable: Option.some(HashSet.empty<string>()),
} satisfies Record.ReadonlyRecord<string, CoverageFacts["gateReaders"]>;

type GateKind = keyof typeof GATE_READERS;

const COVERED: Record.ReadonlyRecord<keyof typeof AUDIENCE_FACTS, ReadonlyArray<GateKind>> = {
  workspace: ["ungated"],
  circle: ["ungated", "circleOfEveryone", "pair", "agentChat"],
  externalCircle: ["circleOfEveryone", "pair", "agentChat"],
  connectedCircle: ["circleOfEveryone", "pair", "agentChat"],
  pair: ["ungated", "circleOfEveryone", "pair", "agentChat"],
  pairWithDeactivatedMember: [
    "ungated",
    "circleOfEveryone",
    "circleOfAda",
    "pair",
    "agentChat",
    "member",
  ],
  selfPairAsMember: ["ungated", "circleOfEveryone", "circleOfAda", "pair", "agentChat", "member"],
  agentChat: ["ungated", "circleOfEveryone"],
  circleWithNoActiveMembers: ["ungated"],
};

const TRUTH_TABLE = Array.flatMap(Record.toEntries(AUDIENCE_FACTS), ([audience, facts]) =>
  Array.map(Record.toEntries(GATE_READERS), ([gate, gateReaders]) => ({
    audience,
    gate,
    facts: { ...facts, gateReaders },
    covered: Array.contains(COVERED[audience], gate),
  })),
);

describe("covers", () => {
  it.each(TRUTH_TABLE)(
    "a $audience audience over a $gate gate is covered: $covered",
    ({ facts, covered }) => {
      expect(covers(facts)).toBe(covered);
    },
  );
});

const GATES = {
  ungated: Option.none(),
  publicCircle: Option.some(circleStoryGate(PUBLIC_CIRCLE_ID)),
  publicPostsCircle: Option.some(circleStoryGate(PUBLIC_POSTS_CIRCLE_ID)),
  everyoneCircle: Option.some(circleStoryGate(EVERYONE_PRIVATE_CIRCLE_ID)),
  soloCircle: Option.some(circleStoryGate(SOLO_CIRCLE_ID)),
  pair: Option.some(pairStoryGate(FABIA_MEMBER_ID, BRUNO_MEMBER_ID)),
  member: Option.some(memberStoryGate(BRUNO_MEMBER_ID)),
  agentChat: Option.some(agentChatStoryGate(PRIVATE_CHAT_ID)),
} satisfies Record.ReadonlyRecord<string, Option.Option<StoryGate>>;

type WorldGate = keyof typeof GATES;

const WORLD_GATE_NAMES = Record.keys(GATES);

const gated = (gate: StoryGate) => StoryAudience.Gated({ gate });

const label = (gate: Option.Option<StoryGate>) => Option.getOrElse(gate, () => "ungated");

const coveredNames = (audience: StoryAudience) =>
  Effect.map(
    filterCovered({
      organizationId: REINTERSECT_ORG_ID,
      audience,
      gates: Array.map(WORLD_GATE_NAMES, (name) => GATES[name]),
    }),
    (covered) => Array.map(covered, label),
  );

const expectedNames = (names: ReadonlyArray<WorldGate>) =>
  Array.map(
    Array.filter(WORLD_GATE_NAMES, (name) => Array.contains(names, name)),
    (name) => label(GATES[name]),
  );

const WORLD_TABLE: ReadonlyArray<readonly [string, StoryAudience, ReadonlyArray<WorldGate>]> = [
  ["workspace", StoryAudience.Workspace(), ["ungated", "publicCircle", "publicPostsCircle"]],
  [
    "private circle",
    gated(circleStoryGate(PRIVATE_CIRCLE_ID)),
    ["ungated", "publicCircle", "publicPostsCircle", "everyoneCircle", "pair", "agentChat"],
  ],
  [
    "external circle",
    gated(circleStoryGate(EXTERNAL_CIRCLE_ID)),
    ["everyoneCircle", "pair", "agentChat"],
  ],
  [
    "connected circle",
    gated(circleStoryGate(CONNECTED_CIRCLE_ID)),
    ["everyoneCircle", "pair", "agentChat"],
  ],
  [
    "pair",
    gated(pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID)),
    ["ungated", "publicCircle", "publicPostsCircle", "everyoneCircle", "pair", "agentChat"],
  ],
  [
    "self pair",
    gated(pairStoryGate(BRUNO_MEMBER_ID, BRUNO_MEMBER_ID)),
    [
      "ungated",
      "publicCircle",
      "publicPostsCircle",
      "everyoneCircle",
      "soloCircle",
      "pair",
      "member",
      "agentChat",
    ],
  ],
  [
    "agent chat",
    gated(agentChatStoryGate(PRIVATE_CHAT_ID)),
    ["ungated", "publicCircle", "publicPostsCircle", "everyoneCircle", "pair", "agentChat"],
  ],
];

describe("filterCovered", () => {
  it.effect(
    "covers every gate kind for every audience kind from the workspace's memberships",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        yield* Effect.forEach(WORLD_TABLE, ([name, audience, covered]) =>
          Effect.map(coveredNames(audience), (names) =>
            expect({ audience: name, covered: names }).toEqual({
              audience: name,
              covered: expectedNames(covered),
            }),
          ),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "counts only active members, so a deactivated member stops narrowing the audience",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* deactivateMember(FABIA_MEMBER_ID);

        expect(yield* coveredNames(gated(pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID)))).toEqual(
          expectedNames([
            "ungated",
            "publicCircle",
            "publicPostsCircle",
            "everyoneCircle",
            "soloCircle",
            "pair",
            "member",
            "agentChat",
          ]),
        );
        expect(yield* coveredNames(gated(circleStoryGate(PRIVATE_CIRCLE_ID)))).toEqual(
          expectedNames([
            "ungated",
            "publicCircle",
            "publicPostsCircle",
            "everyoneCircle",
            "soloCircle",
            "pair",
            "member",
            "agentChat",
          ]),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "lets an audience with no active readers cover only ungated material",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const audience = gated(circleStoryGate(EMPTY_CIRCLE_ID));

        expect(yield* coveredNames(audience)).toEqual(
          expectedNames(["ungated", "publicCircle", "publicPostsCircle"]),
        );
        expect(
          yield* coversGate({
            organizationId: REINTERSECT_ORG_ID,
            audience,
            gate: Option.some(circleStoryGate(EMPTY_CIRCLE_ID)),
          }),
        ).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps the input order and repeats, and covers nothing outside the workspace",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const covered = yield* filterCovered({
          organizationId: REINTERSECT_ORG_ID,
          audience: gated(circleStoryGate(PRIVATE_CIRCLE_ID)),
          gates: [
            GATES.pair,
            GATES.soloCircle,
            GATES.ungated,
            GATES.pair,
            Option.some(circleStoryGate("stories-access-missing")),
          ],
        });

        expect(Array.map(covered, label)).toEqual([
          label(GATES.pair),
          "ungated",
          label(GATES.pair),
        ]);
        expect(
          yield* coversGate({
            organizationId: "another-workspace",
            audience: gated(circleStoryGate(PRIVATE_CIRCLE_ID)),
            gate: GATES.pair,
          }),
        ).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
