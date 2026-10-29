import type { StoryGate } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  StoryAudience,
} from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, HashMap, HashSet, Option, Order, Record } from "effect";
import { readersOfAudience, readersOfGates } from "./readers.ts";
import {
  ACCESS_TEST_TIMEOUT,
  CIRCLE_CHAT_ID,
  DELETED_CHAT_ID,
  deactivateMember,
  disableMembership,
  EMPTY_CIRCLE_ID,
  PRIVATE_CHAT_ID,
  PRIVATE_CIRCLE_ID,
  PUBLIC_POSTS_CIRCLE_ID,
  seedAccessWorld,
} from "./testFixtures.ts";
import { Readers } from "./types.ts";

const GATES = {
  privateCircle: circleStoryGate(PRIVATE_CIRCLE_ID),
  publicPostsCircle: circleStoryGate(PUBLIC_POSTS_CIRCLE_ID),
  emptyCircle: circleStoryGate(EMPTY_CIRCLE_ID),
  missingCircle: circleStoryGate("stories-access-missing"),
  pair: pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
  member: memberStoryGate(AUSTIN_MEMBER_ID),
  sharedWithPerson: agentChatStoryGate(PRIVATE_CHAT_ID),
  sharedWithCircles: agentChatStoryGate(CIRCLE_CHAT_ID),
  deletedChat: agentChatStoryGate(DELETED_CHAT_ID),
};

const readerIds = (readers: HashMap.HashMap<StoryGate, HashSet.HashSet<string>>, gate: StoryGate) =>
  Option.match(HashMap.get(readers, gate), {
    onNone: () => ["missing"],
    onSome: (memberIds) => Array.sort(HashSet.toValues(memberIds), Order.string),
  });

const sorted = (...memberIds: ReadonlyArray<string>) => Array.sort(memberIds, Order.string);

const loadReaders = readersOfGates({
  organizationId: REINTERSECT_ORG_ID,
  gates: Record.values(GATES),
});

describe("readersOfGates", () => {
  it.effect(
    "reads circle members, the people of a pair or member gate, and everyone who can open an agent chat",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const readers = yield* loadReaders;

        expect(readerIds(readers, GATES.privateCircle)).toEqual(
          sorted(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
        );
        expect(readerIds(readers, GATES.publicPostsCircle)).toEqual(
          sorted(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, AUSTIN_MEMBER_ID),
        );
        expect(readerIds(readers, GATES.emptyCircle)).toEqual([]);
        expect(readerIds(readers, GATES.missingCircle)).toEqual([]);
        expect(readerIds(readers, GATES.pair)).toEqual(sorted(BRUNO_MEMBER_ID, FABIA_MEMBER_ID));
        expect(readerIds(readers, GATES.member)).toEqual([AUSTIN_MEMBER_ID]);
        expect(readerIds(readers, GATES.sharedWithPerson)).toEqual(
          sorted(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
        );
        expect(readerIds(readers, GATES.sharedWithCircles)).toEqual(
          sorted(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
        );
        expect(readerIds(readers, GATES.deletedChat)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves out deactivated members and disabled memberships",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* deactivateMember(FABIA_MEMBER_ID);
        yield* disableMembership({ memberId: BRUNO_MEMBER_ID, teamId: PUBLIC_POSTS_CIRCLE_ID });

        const readers = yield* loadReaders;

        expect(readerIds(readers, GATES.privateCircle)).toEqual([BRUNO_MEMBER_ID]);
        expect(readerIds(readers, GATES.publicPostsCircle)).toEqual([AUSTIN_MEMBER_ID]);
        expect(readerIds(readers, GATES.pair)).toEqual([BRUNO_MEMBER_ID]);
        expect(readerIds(readers, GATES.sharedWithPerson)).toEqual([BRUNO_MEMBER_ID]);
        expect(readerIds(readers, GATES.sharedWithCircles)).toEqual([BRUNO_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "reads nobody for gates in another workspace",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const readers = yield* readersOfGates({
          organizationId: "another-workspace",
          gates: Record.values(GATES),
        });

        expect(Array.flatMap(Record.values(GATES), (gate) => readerIds(readers, gate))).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});

describe("readersOfAudience", () => {
  it.effect(
    "reads every active member for the workspace and the gate's readers otherwise",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        expect(
          yield* readersOfAudience({
            organizationId: REINTERSECT_ORG_ID,
            audience: StoryAudience.Workspace(),
          }),
        ).toEqual(Readers.AllActiveMembers());

        const circle = yield* readersOfAudience({
          organizationId: REINTERSECT_ORG_ID,
          audience: StoryAudience.Gated({ gate: GATES.privateCircle }),
        });

        expect(
          Readers.$match(circle, {
            AllActiveMembers: () => ["everyone"],
            Members: ({ memberIds }) => Array.sort(HashSet.toValues(memberIds), Order.string),
          }),
        ).toEqual(sorted(BRUNO_MEMBER_ID, FABIA_MEMBER_ID));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
