import { describe, expect, it } from "@effect/vitest";
import { REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import {
  blockLine,
  SHARED_DM_MEMBER,
  SHARED_DM_PAIR,
  seedSharedDmStory,
} from "#stories/write/sharedDmTestFixtures";
import { STORY_ALREADY_TOLD } from "#stories/write/types";
import { gatherInteractiveContext, readInteractiveStory } from "./context.ts";
import { segmentPrompt } from "./prompt.ts";
import { INTERACTIVE_TEST_TIMEOUT } from "./testFixtures.ts";

const STORY_ID = "interactive-shared-dm-story";

describe("gatherInteractiveContext", () => {
  it.effect(
    "shows a member-gate /agent run the pair's section, marked already told",
    () =>
      Effect.gen(function* () {
        const memory = yield* seedSharedDmStory(STORY_ID);

        const story = yield* Effect.provide(
          readInteractiveStory({
            organizationId: REINTERSECT_ORG_ID,
            storyId: STORY_ID,
            gate: SHARED_DM_MEMBER,
          }),
          memory.layer,
        );
        const context = yield* gatherInteractiveContext(story);
        const reads = yield* memory.requests;
        const prompt = segmentPrompt({
          context,
          promptBlockId: "s2",
          instruction: "Sum up where the paywall stands.",
          previousAnswer: Option.none(),
          tools: false,
        });
        const told = (blockId: string) =>
          Option.map(blockLine(prompt.user, blockId), (line) => line.includes(STORY_ALREADY_TOLD));

        expect(Array.map(reads, ({ request }) => request)).toEqual([
          { gates: [SHARED_DM_MEMBER, SHARED_DM_PAIR] },
        ]);
        expect(Array.map(context.ctx.blocks, ({ blockId }) => blockId)).toEqual([
          "title",
          "p1",
          "s1",
          "s2",
        ]);
        expect(context.ctx.covered(SHARED_DM_PAIR)).toBe(true);
        expect(told("s1")).toEqual(Option.some(true));
        expect(told("p1")).toEqual(Option.some(true));
        expect(prompt.instructions).toContain(`A block marked ${STORY_ALREADY_TOLD}`);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a pair-gate run blind to the member's section",
    () =>
      Effect.gen(function* () {
        const memory = yield* seedSharedDmStory(STORY_ID);

        const story = yield* Effect.provide(
          readInteractiveStory({
            organizationId: REINTERSECT_ORG_ID,
            storyId: STORY_ID,
            gate: SHARED_DM_PAIR,
          }),
          memory.layer,
        );
        const context = yield* gatherInteractiveContext(story);

        expect(story.readGates).toEqual([SHARED_DM_PAIR]);
        expect(Array.map(context.ctx.blocks, ({ blockId }) => blockId)).toEqual([
          "title",
          "p1",
          "s1",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );
});
