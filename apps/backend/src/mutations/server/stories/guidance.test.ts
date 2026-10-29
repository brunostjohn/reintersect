import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryGuidanceChangeSchema } from "@reintersect/zero/mutations";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_TEAM_ID, PrismaService } from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import {
  STORY_GATE_REFUSED_MESSAGE,
  STORY_GUIDANCE_FULL_MESSAGE,
  STORY_GUIDANCE_MAX_LINES,
} from "@reintersect/zero/mutations";
import { Array, Clock, Duration, Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  seedStory,
  seedStoryGuidance,
} from "#__test__/index";
import { CREATED_AT_PAST_TOLERANCE } from "#mutations/server/createdAt";
import { storyGuidanceServerMutators } from "#mutations/server/stories/guidance";
import {
  runStoryMutation,
  storyEvents,
  storyLabelsOf,
} from "#mutations/server/stories/testFixtures";

type Ctx = typeof BRUNO_CTX;

const EDITED_TEXT = "Lead with who is waiting";

const ADDED_TEXT = "Name the person it waits on";

const BRUNO_GATE = circleStoryGate(BRUNO_TEAM_ID);

interface AddOptions {
  readonly ctx: Ctx;
  readonly storyId: string;
  readonly gate: StoryGate | null;
  readonly createdAt: number;
}

const add = ({ ctx, storyId, gate, createdAt }: AddOptions) =>
  storyGuidanceServerMutators.addGuidance.effect({
    args: { id: createId(), storyId, gate, kind: "instruction", text: ADDED_TEXT, createdAt },
    ctx,
  });

const guidanceOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyGuidance.findMany({ where: { storyId }, orderBy: { createdAt: "asc" } }),
  );

describe("[zero.server] stories.addGuidance", () => {
  it.live(
    "adds a person's line, logs it as a guidance steer and captures it without the text",
    Effect.fn(
      function* () {
        const now = yield* Clock.currentTimeMillis;
        const story = yield* seedStory();

        expect(
          yield* runStoryMutation(
            add({ ctx: BRUNO_CTX, storyId: story.id, gate: BRUNO_GATE, createdAt: 0 }),
          ),
        ).toStrictEqual(Exit.void);

        const [line] = yield* guidanceOf(story.id);
        const { steers } = yield* storyLabelsOf(story.id);
        const events = yield* storyEvents("story_guidance_edited");

        expect(line).toMatchObject({
          text: ADDED_TEXT,
          authorKind: "person",
          gateKey: BRUNO_GATE,
          status: "active",
        });
        expect(line?.createdAt.getTime()).toBeGreaterThanOrEqual(
          now - Duration.toMillis(CREATED_AT_PAST_TOLERANCE),
        );
        expect(steers).toMatchObject([
          {
            kind: "guidanceEdit",
            gateKey: BRUNO_GATE,
            beforeText: null,
            afterText: ADDED_TEXT,
            outcome: "add",
            guidanceIds: [line?.id],
          },
        ]);
        expect(events).toMatchObject([{ story_id: story.id, action: "add" }]);
        expect(JSON.stringify(events)).not.toContain(ADDED_TEXT);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "refuses a gate the caller doesn't pass and a full gate, writing and capturing nothing",
    Effect.fn(
      function* () {
        const now = yield* Clock.currentTimeMillis;
        const story = yield* seedStory();
        const full = yield* seedStory();

        yield* Effect.forEach(
          Array.range(1, STORY_GUIDANCE_MAX_LINES),
          () => seedStoryGuidance({ storyId: full.id }),
          { discard: true },
        );

        expect(
          yield* runStoryMutation(
            add({ ctx: FABIA_CTX, storyId: story.id, gate: BRUNO_GATE, createdAt: now }),
          ),
        ).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: STORY_GATE_REFUSED_MESSAGE })),
        );
        expect(
          yield* runStoryMutation(
            add({ ctx: BRUNO_CTX, storyId: full.id, gate: null, createdAt: now }),
          ),
        ).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: STORY_GUIDANCE_FULL_MESSAGE,
              argumentName: "text",
            }),
          ),
        );
        expect(yield* guidanceOf(story.id)).toEqual([]);
        expect(yield* guidanceOf(full.id)).toHaveLength(STORY_GUIDANCE_MAX_LINES);
        expect(yield* storyLabelsOf(story.id)).toStrictEqual({ steers: [], corrections: [] });
        expect(yield* storyLabelsOf(full.id)).toStrictEqual({ steers: [], corrections: [] });
        expect(yield* storyEvents("story_guidance_edited")).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] stories.editGuidance", () => {
  it.live(
    "logs each change as a guidance steer and captures it without the line's text",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const guidance = yield* seedStoryGuidance({ storyId: story.id });
        const edit = (change: typeof StoryGuidanceChangeSchema.Type) =>
          runStoryMutation(
            storyGuidanceServerMutators.editGuidance.effect({
              args: { guidanceId: guidance.id, change },
              ctx: BRUNO_CTX,
            }),
          );

        expect(yield* edit({ _tag: "edit", text: EDITED_TEXT })).toStrictEqual(Exit.void);
        expect(yield* edit({ _tag: "edit", text: EDITED_TEXT })).toStrictEqual(Exit.void);
        expect(yield* edit({ _tag: "retire" })).toStrictEqual(Exit.void);

        const { steers } = yield* storyLabelsOf(story.id);
        const events = yield* storyEvents("story_guidance_edited");

        expect(steers).toHaveLength(2);
        expect(steers).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              kind: "guidanceEdit",
              beforeText: guidance.text,
              afterText: EDITED_TEXT,
              outcome: "edit",
              guidanceIds: [guidance.id],
            }),
            expect.objectContaining({
              kind: "guidanceEdit",
              beforeText: EDITED_TEXT,
              afterText: null,
              outcome: "retire",
            }),
          ]),
        );
        expect(events).toMatchObject([
          { story_id: story.id, action: "edit" },
          { story_id: story.id, action: "retire" },
        ]);
        expect(JSON.stringify(events)).not.toContain(EDITED_TEXT);
        expect(JSON.stringify(events)).not.toContain(guidance.text);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
