import type { StoryGate } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  StoryAudience,
} from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Either, HashSet, Option } from "effect";
import { loadMergeCompatibility, mergeCompatibility, personMergeGate } from "./merge.ts";
import {
  ACCESS_TEST_TIMEOUT,
  EVERYONE_PRIVATE_CIRCLE_ID,
  PRIVATE_CIRCLE_ID,
  SOLO_CIRCLE_ID,
  seedAccessWorld,
} from "./testFixtures.ts";
import { Readers } from "./types.ts";

const members = (...memberIds: ReadonlyArray<string>) =>
  Readers.Members({ memberIds: HashSet.fromIterable(memberIds) });

const WORKSPACE = { audience: StoryAudience.Workspace(), readers: Readers.AllActiveMembers() };

const CIRCLE_A = circleStoryGate("circle-a");

const CIRCLE_B = circleStoryGate("circle-b");

const PAIR = pairStoryGate("ada", "bo");

const gated = (gate: StoryGate) => StoryAudience.Gated({ gate });

const CIRCLE_A_OF_ADA_AND_BO = { audience: gated(CIRCLE_A), readers: members("ada", "bo") };

const CIRCLE_B_OF_EVERYONE = { audience: gated(CIRCLE_B), readers: members("ada", "bo", "cy") };

const CIRCLE_B_OF_ADA = { audience: gated(CIRCLE_B), readers: members("ada") };

const PAIR_OF_ADA_AND_BO = { audience: gated(PAIR), readers: members("ada", "bo") };

describe("personMergeGate", () => {
  it("keeps one audience ungated and wraps a different audience in the source gate", () => {
    const circle = (teamId: string) => gated(circleStoryGate(teamId));

    expect(
      personMergeGate({ source: StoryAudience.Workspace(), target: StoryAudience.Workspace() }),
    ).toStrictEqual(Option.some(null));
    expect(personMergeGate({ source: circle("a"), target: circle("a") })).toStrictEqual(
      Option.some(null),
    );
    expect(
      personMergeGate({ source: circle("a"), target: StoryAudience.Workspace() }),
    ).toStrictEqual(Option.some(circleStoryGate("a")));
    expect(personMergeGate({ source: circle("a"), target: circle("b") })).toStrictEqual(
      Option.some(circleStoryGate("a")),
    );
    expect(
      personMergeGate({ source: StoryAudience.Workspace(), target: circle("a") }),
    ).toStrictEqual(Option.none());
  });
});

describe("mergeCompatibility", () => {
  it.each([
    {
      name: "workspace into workspace merges ungated",
      source: WORKSPACE,
      target: WORKSPACE,
      expected: Either.right({ gate: null }),
    },
    {
      name: "a circle into the workspace keeps the circle gate",
      source: CIRCLE_A_OF_ADA_AND_BO,
      target: WORKSPACE,
      expected: Either.right({ gate: CIRCLE_A }),
    },
    {
      name: "a pair into the workspace keeps the pair gate",
      source: PAIR_OF_ADA_AND_BO,
      target: WORKSPACE,
      expected: Either.right({ gate: PAIR }),
    },
    {
      name: "the workspace never merges into a circle",
      source: WORKSPACE,
      target: CIRCLE_B_OF_EVERYONE,
      expected: Either.left("narrowerTarget"),
    },
    {
      name: "a circle merges into a circle every one of its readers is in",
      source: CIRCLE_A_OF_ADA_AND_BO,
      target: CIRCLE_B_OF_EVERYONE,
      expected: Either.right({ gate: CIRCLE_A }),
    },
    {
      name: "a circle never merges into a circle some of its readers aren't in",
      source: CIRCLE_A_OF_ADA_AND_BO,
      target: CIRCLE_B_OF_ADA,
      expected: Either.left("narrowerTarget"),
    },
    {
      name: "a story merges into another story with the same audience ungated",
      source: CIRCLE_A_OF_ADA_AND_BO,
      target: { audience: gated(CIRCLE_A), readers: members("ada", "bo") },
      expected: Either.right({ gate: null }),
    },
  ])("$name", ({ source, target, expected }) => {
    expect(mergeCompatibility({ source, target })).toStrictEqual(expected);
  });
});

describe("loadMergeCompatibility", () => {
  it.effect(
    "reads circle membership to decide whether every source reader can read the target",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const circle = (teamId: string) => gated(circleStoryGate(teamId));
        const check = (source: StoryAudience, target: StoryAudience) =>
          loadMergeCompatibility({ organizationId: REINTERSECT_ORG_ID, source, target });

        const intoEveryone = yield* check(
          circle(PRIVATE_CIRCLE_ID),
          circle(EVERYONE_PRIVATE_CIRCLE_ID),
        );
        const intoSolo = yield* check(circle(PRIVATE_CIRCLE_ID), circle(SOLO_CIRCLE_ID));
        const pairIntoPrivate = yield* check(
          gated(pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID)),
          circle(PRIVATE_CIRCLE_ID),
        );
        const memberIntoPair = yield* check(
          gated(memberStoryGate(AUSTIN_MEMBER_ID)),
          gated(pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID)),
        );
        const workspaceIntoEveryone = yield* check(
          StoryAudience.Workspace(),
          circle(EVERYONE_PRIVATE_CIRCLE_ID),
        );

        expect(intoEveryone).toStrictEqual(
          Either.right({ gate: circleStoryGate(PRIVATE_CIRCLE_ID) }),
        );
        expect(intoSolo).toStrictEqual(Either.left("narrowerTarget"));
        expect(pairIntoPrivate).toStrictEqual(
          Either.right({ gate: pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID) }),
        );
        expect(memberIntoPair).toStrictEqual(Either.left("narrowerTarget"));
        expect(workspaceIntoEveryone).toStrictEqual(Either.left("narrowerTarget"));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
