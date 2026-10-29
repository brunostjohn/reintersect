import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID } from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { seedStory } from "#stories/assign/testFixtures";
import { passContext } from "#stories/write/testFixtures";
import { StoryPass } from "#stories/write/types";
import { loadWaitingPeople, NO_WAITING_PEOPLE } from "#stories/write/waitingPeople";
import {
  seedOutsidePerson,
  seedOutsideWait,
  seedWaitingCard,
  WAITING_SEED_AT,
} from "#stories/write/waitingTestFixtures";

const STORY_ID = "waiting-people-story";

const PRIVATE = circleStoryGate("waiting-people-private");

const seedWorld = Effect.gen(function* () {
  yield* seedStory(STORY_ID, { startedAt: WAITING_SEED_AT, lastActivityAt: WAITING_SEED_AT });

  const covered = yield* seedWaitingCard({ storyId: STORY_ID, gate: null });
  const second = yield* seedWaitingCard({ storyId: STORY_ID, gate: null });
  const gated = yield* seedWaitingCard({ storyId: STORY_ID, gate: PRIVATE });
  const removed = yield* seedWaitingCard({ storyId: STORY_ID, gate: null, state: "removed" });
  const dana = yield* seedOutsidePerson({ name: "Dana Scully" });
  const eve = yield* seedOutsidePerson({ name: "Eve Moneypenny" });
  const fox = yield* seedOutsidePerson({ name: "Fox Mulder" });
  const hidden = yield* seedOutsidePerson({ name: "Walter Skinner" });
  const dropped = yield* seedOutsidePerson({ name: "Ada Lovelace" });
  const member = yield* seedOutsidePerson({
    name: "Bruno",
    kind: "member",
    memberId: BRUNO_MEMBER_ID,
  });

  yield* seedOutsideWait({ postId: covered, personId: eve, minute: 2, probable: true });
  yield* seedOutsideWait({ postId: second, personId: dana, minute: 1 });
  yield* seedOutsideWait({ postId: covered, personId: fox, minute: 3, resolved: true });
  yield* seedOutsideWait({ postId: covered, personId: member, minute: 4 });
  yield* seedOutsideWait({ postId: gated, personId: hidden, minute: 5 });
  yield* seedOutsideWait({ postId: removed, personId: dropped, minute: 6 });

  return { dana, eve };
});

describe("loadWaitingPeople", () => {
  it.effect(
    "waits on the open outside waits of the audience's own cards, guesses marked",
    () =>
      Effect.gen(function* () {
        const { dana, eve } = yield* seedWorld;

        const people = yield* loadWaitingPeople(
          passContext({ storyId: STORY_ID, covered: (gate) => gate === null }),
        );

        expect(people).toStrictEqual({ personIds: [dana, eve], probablePersonIds: [eve] });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never names anyone in a gate pass, whose cards its audience may not see",
    () =>
      Effect.gen(function* () {
        yield* seedWorld;

        const people = yield* loadWaitingPeople(
          passContext({
            storyId: STORY_ID,
            pass: StoryPass.Gate({ gate: PRIVATE }),
            covered: () => true,
          }),
        );

        expect(people).toStrictEqual(NO_WAITING_PEOPLE);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
