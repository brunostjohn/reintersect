import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { circleStoryGate, type StoryGate } from "@reintersect/effect/schema";
import {
  type StoryPassageAnchor,
  storyReactionAnchorKey,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  STORY_SEED_TIME,
  sandboxBrunoCtx,
  seedStory,
  seedStoryReaction,
} from "#__test__/index";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { STORY_GATE_REFUSED_MESSAGE, STORY_UNAVAILABLE_MESSAGE } from "#mutations/stories/access";
import { storyReactionClientMutators } from "#mutations/stories/reactions";

type Ctx = typeof BRUNO_CTX;

const PASSAGE: StoryPassageAnchor = {
  blockId: "block-launch",
  exact: "ships Friday",
  prefix: "The app ",
  suffix: ".",
  start: 8,
};

interface ReactOptions {
  readonly storyId: string;
  readonly anchor?: StoryPassageAnchor;
  readonly gate?: StoryGate | null;
}

const react = (ctx: Ctx, { storyId, anchor, gate = null }: ReactOptions) =>
  runMutator(storyReactionClientMutators.react, {
    args: { id: createId(), storyId, emoji: "👍", createdAt: STORY_SEED_TIME, anchor, gate },
    ctx,
  }).pipe(Effect.exit);

const unreact = (ctx: Ctx, storyId: string, anchorKey: string) =>
  runMutator(storyReactionClientMutators.unreact, {
    args: { storyId, emoji: "👍", anchorKey },
    ctx,
  }).pipe(Effect.exit);

const reactionsOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyReaction.findMany({ where: { storyId }, orderBy: { anchorKey: "asc" } }),
  );

describe("[zero.client] stories.react", () => {
  it.effect(
    "reacts to the whole story and to a passage, carrying the passage's gate",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const gate = circleStoryGate(BRUNO_TEAM_ID);

        expect(yield* react(BRUNO_CTX, { storyId: story.id })).toStrictEqual(Exit.void);
        expect(yield* react(BRUNO_CTX, { storyId: story.id, anchor: PASSAGE, gate })).toStrictEqual(
          Exit.void,
        );
        expect(storyReactionAnchorKey(PASSAGE)).toBe("block-launch:8:ships Friday");
        expect(yield* reactionsOf(story.id)).toMatchObject([
          {
            memberId: BRUNO_MEMBER_ID,
            anchorKey: "block-launch:8:ships Friday",
            anchor: PASSAGE,
            gateKind: "circle",
            gateKey: gate,
            gateTeamId: BRUNO_TEAM_ID,
            gatePairAId: null,
          },
          {
            memberId: BRUNO_MEMBER_ID,
            anchorKey: "story",
            anchor: null,
            gateKind: "story",
            gateKey: "story",
            gateTeamId: null,
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses the same reaction twice",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();

        yield* react(BRUNO_CTX, { storyId: story.id });

        expect(yield* react(BRUNO_CTX, { storyId: story.id })).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "Reaction already exists",
              entityName: "storyReaction",
            }),
          ),
        );
        expect(yield* react(FABIA_CTX, { storyId: story.id })).toStrictEqual(Exit.void);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses other workspaces, private circles the caller isn't in and gates they don't pass",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const circleStory = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
        });
        const outsider = yield* sandboxBrunoCtx;
        const unavailable = Exit.fail(
          new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE }),
        );

        expect(yield* react(outsider, { storyId: story.id })).toStrictEqual(unavailable);
        expect(yield* react(FABIA_CTX, { storyId: circleStory.id })).toStrictEqual(unavailable);
        expect(
          yield* react(FABIA_CTX, {
            storyId: story.id,
            anchor: PASSAGE,
            gate: circleStoryGate(BRUNO_TEAM_ID),
          }),
        ).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: STORY_GATE_REFUSED_MESSAGE })),
        );
        expect(yield* reactionsOf(story.id)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] stories.unreact", () => {
  it.effect(
    "removes only the caller's own reaction, and only behind gates they pass",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const unavailable = Exit.fail(
          new NotAllowedException({ message: "That reaction isn't available." }),
        );

        yield* seedStoryReaction({ storyId: story.id, memberId: BRUNO_MEMBER_ID });
        yield* seedStoryReaction({
          storyId: story.id,
          memberId: FABIA_MEMBER_ID,
          anchorKey: "gated-passage",
          gate: circleStoryGate(BRUNO_TEAM_ID),
        });

        expect(yield* unreact(FABIA_CTX, story.id, "story")).toStrictEqual(unavailable);
        expect(yield* unreact(FABIA_CTX, story.id, "gated-passage")).toStrictEqual(unavailable);
        expect(yield* unreact(BRUNO_CTX, story.id, "story")).toStrictEqual(Exit.void);
        expect(yield* reactionsOf(story.id)).toMatchObject([
          { memberId: FABIA_MEMBER_ID, anchorKey: "gated-passage" },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
