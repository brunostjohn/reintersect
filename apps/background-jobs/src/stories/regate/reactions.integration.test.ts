import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryReadBlock } from "@reintersect/story-doc";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  STORY_UNGATED_KEY,
} from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { reconcileStoryReactions } from "./reactions.ts";
import { seedRegateStory } from "./testFixtures.ts";

const STORY_ID = "story-regate-reactions";

const PRIVATE_GATE = circleStoryGate(PRIVATE_CIRCLE_ID);

const anchorAt = (blockId: string) => ({
  blockId,
  exact: "Ship it",
  prefix: "We said ",
  suffix: " Friday.",
  start: 8,
});

const block = (blockId: string, gate: StoryGate | null): StoryReadBlock => ({
  blockId,
  hash: `hash-${blockId}`,
  gate,
  origin: null,
  region: "body",
});

interface SeedReactionOptions {
  readonly memberId: string;
  readonly blockId: string | null;
  readonly gate: StoryGate | null;
}

const seedReaction = Effect.fn("test.regate.seedReaction")(function* ({
  memberId,
  blockId,
  gate,
}: SeedReactionOptions) {
  const db = yield* PrismaService;

  return yield* db.storyReaction.create({
    data: {
      storyId: STORY_ID,
      memberId,
      emoji: "👍",
      ...(blockId === null ? {} : { anchor: anchorAt(blockId) }),
      anchorKey: blockId === null ? "story" : `${blockId}:${gate ?? STORY_UNGATED_KEY}`,
      ...gateColumns(gate),
    },
    select: { id: true },
  });
});

const seedSteerRun = (blockId: string, memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyAgentRun.create({
      data: {
        storyId: STORY_ID,
        memberId,
        kind: "steer",
        state: "applied",
        anchor: anchorAt(blockId),
        instruction: "Tighten this.",
      },
      select: { id: true },
    }),
  );

const reactionGate = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyReaction.findUnique({ where: { id }, select: { gateKey: true, gateTeamId: true } }),
  );

const runAnchor = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyAgentRun.findUniqueOrThrow({ where: { id }, select: { anchor: true } }),
  );

describe("reconcileStoryReactions", () => {
  it.effect(
    "narrows, deletes or keeps passage reactions and blanks stranded steer anchors",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedRegateStory({ storyId: STORY_ID, sources: [], citations: [] });

        const ungated = yield* seedReaction({
          memberId: FABIA_MEMBER_ID,
          blockId: "p-private",
          gate: null,
        });
        const pairHeld = yield* seedReaction({
          memberId: AUSTIN_MEMBER_ID,
          blockId: "p-private",
          gate: pairStoryGate(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID),
        });
        const within = yield* seedReaction({
          memberId: BRUNO_MEMBER_ID,
          blockId: "p-private",
          gate: memberStoryGate(BRUNO_MEMBER_ID),
        });
        const open = yield* seedReaction({
          memberId: AUSTIN_MEMBER_ID,
          blockId: "p-open",
          gate: null,
        });
        const whole = yield* seedReaction({ memberId: BRUNO_MEMBER_ID, blockId: null, gate: null });
        const strandedRun = yield* seedSteerRun("p-private", AUSTIN_MEMBER_ID);
        const readerRun = yield* seedSteerRun("p-private", BRUNO_MEMBER_ID);
        const openRun = yield* seedSteerRun("p-open", AUSTIN_MEMBER_ID);

        const reconciled = yield* reconcileStoryReactions({
          organizationId: REINTERSECT_ORG_ID,
          storyId: STORY_ID,
          blocks: [block("p-private", PRIVATE_GATE), block("p-open", null)],
        });

        expect(reconciled).toStrictEqual({
          reactionsNarrowed: 1,
          reactionsDeleted: 1,
          runAnchorsCleared: 1,
        });
        expect(yield* reactionGate(ungated.id)).toStrictEqual({
          gateKey: PRIVATE_GATE,
          gateTeamId: PRIVATE_CIRCLE_ID,
        });
        expect(yield* reactionGate(pairHeld.id)).toBeNull();
        expect(yield* reactionGate(within.id)).toMatchObject({
          gateKey: memberStoryGate(BRUNO_MEMBER_ID),
        });
        expect(yield* reactionGate(open.id)).toMatchObject({ gateKey: STORY_UNGATED_KEY });
        expect(yield* reactionGate(whole.id)).toMatchObject({ gateKey: STORY_UNGATED_KEY });
        expect(yield* runAnchor(strandedRun.id)).toStrictEqual({
          anchor: { blockId: "p-private", exact: "", prefix: "", suffix: "", start: 8 },
        });
        expect(yield* runAnchor(readerRun.id)).toStrictEqual({ anchor: anchorAt("p-private") });
        expect(yield* runAnchor(openRun.id)).toStrictEqual({ anchor: anchorAt("p-open") });

        const again = yield* reconcileStoryReactions({
          organizationId: REINTERSECT_ORG_ID,
          storyId: STORY_ID,
          blocks: [block("p-private", PRIVATE_GATE), block("p-open", null)],
        });

        expect(again).toStrictEqual({
          reactionsNarrowed: 0,
          reactionsDeleted: 0,
          runAnchorsCleared: 0,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "does nothing when no block is gated",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedRegateStory({ storyId: STORY_ID, sources: [], citations: [] });

        const reaction = yield* seedReaction({
          memberId: FABIA_MEMBER_ID,
          blockId: "p-open",
          gate: null,
        });

        expect(
          yield* reconcileStoryReactions({
            organizationId: REINTERSECT_ORG_ID,
            storyId: STORY_ID,
            blocks: [block("p-open", null)],
          }),
        ).toStrictEqual({ reactionsNarrowed: 0, reactionsDeleted: 0, runAnchorsCleared: 0 });
        expect(yield* reactionGate(reaction.id)).toMatchObject({ gateKey: STORY_UNGATED_KEY });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
