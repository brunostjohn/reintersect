import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_TEAM_ID, PrismaService } from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { STORY_GATE_REFUSED_MESSAGE, STORY_UNAVAILABLE_MESSAGE } from "@reintersect/zero/mutations";
import { Clock, Effect, Exit } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, seedStory } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { storyReactionServerMutators } from "#mutations/server/stories/reactions";
import {
  runStoryMutation,
  type StoryPassageRun,
  storyEvents,
} from "#mutations/server/stories/testFixtures";

const BRUNO_GATE = circleStoryGate(BRUNO_TEAM_ID);

const GATE_REFUSED = Exit.fail(new NotAllowedException({ message: STORY_GATE_REFUSED_MESSAGE }));

const runsFor = (storyId: string): ReadonlyArray<StoryPassageRun> => [
  { storyId, blockId: "block-launch", gate: null, text: "The app ships Friday." },
  { storyId, blockId: "block-pricing", gate: BRUNO_GATE, text: "Pricing moves to annual plans." },
];

const drifted = (blockId: string, exact: string): StoryPassageAnchor => ({
  blockId,
  exact,
  prefix: "",
  suffix: "",
  start: 2,
});

interface ReactOptions {
  readonly storyId: string;
  readonly anchor?: StoryPassageAnchor;
  readonly gate: StoryGate | null;
}

const react = ({ storyId, anchor, gate }: ReactOptions) =>
  Effect.flatMap(Clock.currentTimeMillis, (createdAt) =>
    storyReactionServerMutators.react.effect({
      args: { id: createId(), storyId, emoji: "👍", createdAt, anchor, gate },
      ctx: BRUNO_CTX,
    }),
  );

const reactionsOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyReaction.findMany({ where: { storyId }, orderBy: { anchorKey: "asc" } }),
  );

describe("[zero.server] stories.react", () => {
  it.live(
    "stores the canonical anchor and its gate, and captures each reaction once without its text",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const runs = runsFor(story.id);

        expect(
          yield* runStoryMutation(
            react({
              storyId: story.id,
              anchor: drifted("block-launch", "ships Friday"),
              gate: null,
            }),
            runs,
          ),
        ).toStrictEqual(Exit.void);
        expect(
          yield* runStoryMutation(
            react({
              storyId: story.id,
              anchor: drifted("block-pricing", "annual plans"),
              gate: BRUNO_GATE,
            }),
            runs,
          ),
        ).toStrictEqual(Exit.void);
        expect(
          yield* runStoryMutation(react({ storyId: story.id, gate: null }), runs),
        ).toStrictEqual(Exit.void);
        expect(yield* reactionsOf(story.id)).toMatchObject([
          {
            anchorKey: "block-launch:8:ships Friday",
            anchor: {
              blockId: "block-launch",
              exact: "ships Friday",
              prefix: "The app ",
              suffix: ".",
              start: 8,
            },
            gateKind: "story",
          },
          {
            anchorKey: "block-pricing:17:annual plans",
            anchor: { blockId: "block-pricing", start: 17, prefix: "Pricing moves to " },
            gateKind: "circle",
            gateKey: BRUNO_GATE,
          },
          { anchorKey: "story", anchor: null, gateKind: "story" },
        ]);

        const events = yield* storyEvents("story_reaction_added");

        expect(events).toMatchObject([
          { story_id: story.id, anchored: true, gated: false, emoji_kind: "standard" },
          { story_id: story.id, anchored: true, gated: true, emoji_kind: "standard" },
          { story_id: story.id, anchored: false, gated: false, emoji_kind: "standard" },
        ]);
        expect(JSON.stringify(events)).not.toContain("Friday");
        expect(JSON.stringify(events)).not.toContain("annual");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "refuses a claimed gate that isn't the passage's gate, a passage that doesn't resolve and a gated story-level reaction",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const runs = runsFor(story.id);

        expect(
          yield* runStoryMutation(
            react({
              storyId: story.id,
              anchor: drifted("block-pricing", "annual plans"),
              gate: null,
            }),
            runs,
          ),
        ).toStrictEqual(GATE_REFUSED);
        expect(
          yield* runStoryMutation(
            react({
              storyId: story.id,
              anchor: drifted("block-launch", "ships Friday"),
              gate: BRUNO_GATE,
            }),
            runs,
          ),
        ).toStrictEqual(GATE_REFUSED);
        expect(
          yield* runStoryMutation(
            react({
              storyId: story.id,
              anchor: drifted("block-launch", "ships Monday"),
              gate: null,
            }),
            runs,
          ),
        ).toStrictEqual(GATE_REFUSED);
        expect(
          yield* runStoryMutation(react({ storyId: story.id, gate: BRUNO_GATE }), runs),
        ).toStrictEqual(GATE_REFUSED);
        expect(yield* reactionsOf(story.id)).toStrictEqual([]);
        expect(yield* storyEvents("story_reaction_added")).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "fails as unavailable when passages can't be resolved",
    Effect.fn(
      function* () {
        const story = yield* seedStory();

        const result = yield* runInServerTransaction(
          react({ storyId: story.id, anchor: drifted("block-launch", "ships Friday"), gate: null }),
        ).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE })),
        );
        expect(yield* reactionsOf(story.id)).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
