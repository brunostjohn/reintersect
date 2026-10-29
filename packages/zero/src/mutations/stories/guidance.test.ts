import type { StoryGate } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { Array, Effect, Exit, Schema } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runTransaction,
  STORY_SEED_TIME,
  sandboxBrunoCtx,
  seedStory,
  seedStoryGuidance,
} from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { STORY_GATE_REFUSED_MESSAGE, STORY_UNAVAILABLE_MESSAGE } from "#mutations/stories/access";
import {
  STORY_GUIDANCE_FULL_MESSAGE,
  STORY_GUIDANCE_PERSON_RETIRED_REASON,
  storyGuidanceClientMutators,
} from "#mutations/stories/guidance";
import {
  STORY_GUIDANCE_TEXT_MAX_LENGTH,
  StoryAddGuidanceArgsSchema,
  StoryEditGuidanceArgsSchema,
} from "#mutations/stories/schemas";

type Ctx = typeof BRUNO_CTX;

const LINE_UNAVAILABLE = Exit.fail(
  new NotAllowedException({ message: "That guidance line isn't available." }),
);

const UNAVAILABLE = Exit.fail(new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE }));

const GATE_REFUSED = Exit.fail(new NotAllowedException({ message: STORY_GATE_REFUSED_MESSAGE }));

const GUIDANCE_FULL = Exit.fail(
  new InvalidArgumentException({ message: STORY_GUIDANCE_FULL_MESSAGE, argumentName: "text" }),
);

const BRUNO_GATE = circleStoryGate(BRUNO_TEAM_ID);

const GUIDANCE_ADDED_AT = STORY_SEED_TIME + 60_000;

const FULL_LINE = "x".repeat(STORY_GUIDANCE_TEXT_MAX_LENGTH);

const editGuidance = (ctx: Ctx, args: typeof StoryEditGuidanceArgsSchema.Encoded) =>
  Schema.decodeUnknown(StoryEditGuidanceArgsSchema)(args).pipe(
    Effect.andThen((decoded) =>
      runTransaction(storyGuidanceClientMutators.editGuidance.effect({ args: decoded, ctx })),
    ),
    Effect.exit,
  );

const edit = (ctx: Ctx, guidanceId: string, text: string) =>
  editGuidance(ctx, { guidanceId, change: { _tag: "edit", text } });

const retire = (ctx: Ctx, guidanceId: string) =>
  editGuidance(ctx, { guidanceId, change: { _tag: "retire" } });

interface AddOptions {
  readonly storyId: string;
  readonly gate?: StoryGate | null;
  readonly text?: string;
}

const add = (ctx: Ctx, { storyId, gate = null, text = "Keep it short" }: AddOptions) =>
  Schema.decodeUnknown(StoryAddGuidanceArgsSchema)({
    id: createId(),
    storyId,
    gate,
    kind: "instruction",
    text,
    createdAt: GUIDANCE_ADDED_AT,
  }).pipe(
    Effect.andThen((args) =>
      runTransaction(storyGuidanceClientMutators.addGuidance.effect({ args, ctx })),
    ),
    Effect.exit,
  );

const guidanceRow = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.storyGuidance.findUniqueOrThrow({ where: { id } }));

const guidanceOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) => db.storyGuidance.findMany({ where: { storyId } }));

describe("[zero.client] stories.addGuidance", () => {
  it.effect(
    "adds a person's line under the gate they pass and refuses stories and gates they can't open",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const circleStory = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
        });
        const merged = yield* seedStory({ mergedIntoStoryId: story.id });
        const outsider = yield* sandboxBrunoCtx;

        expect(
          yield* add(BRUNO_CTX, {
            storyId: story.id,
            gate: BRUNO_GATE,
            text: "  Lead with who it's waiting on ",
          }),
        ).toStrictEqual(Exit.void);
        expect(yield* guidanceOf(story.id)).toMatchObject([
          {
            organizationId: story.organizationId,
            kind: "instruction",
            text: "Lead with who it's waiting on",
            authorKind: "person",
            authorMemberId: BRUNO_MEMBER_ID,
            gateKind: "circle",
            gateKey: BRUNO_GATE,
            gateTeamId: BRUNO_TEAM_ID,
            steerIds: [],
            assertedAt: null,
            status: "active",
            editedAt: null,
            createdAt: new Date(GUIDANCE_ADDED_AT),
          },
        ]);

        expect(yield* add(FABIA_CTX, { storyId: story.id, gate: BRUNO_GATE })).toStrictEqual(
          GATE_REFUSED,
        );
        expect(yield* add(FABIA_CTX, { storyId: circleStory.id })).toStrictEqual(UNAVAILABLE);
        expect(yield* add(outsider, { storyId: story.id })).toStrictEqual(UNAVAILABLE);
        expect(yield* add(BRUNO_CTX, { storyId: merged.id })).toStrictEqual(UNAVAILABLE);
        expect(yield* guidanceOf(story.id)).toHaveLength(1);
        expect(yield* guidanceOf(circleStory.id)).toEqual([]);
        expect(yield* guidanceOf(merged.id)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "holds each gate to twelve live lines and 1200 characters, counting only that gate",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const wordy = yield* seedStory();

        yield* Effect.forEach(Array.range(1, 11), () => seedStoryGuidance({ storyId: story.id }), {
          discard: true,
        });
        yield* seedStoryGuidance({ storyId: story.id, status: "retired" });
        yield* seedStoryGuidance({ storyId: wordy.id, text: FULL_LINE });
        yield* seedStoryGuidance({ storyId: wordy.id, text: FULL_LINE });
        yield* seedStoryGuidance({ storyId: wordy.id, text: FULL_LINE, status: "retired" });

        expect(yield* add(BRUNO_CTX, { storyId: story.id })).toStrictEqual(Exit.void);
        expect(yield* add(BRUNO_CTX, { storyId: story.id })).toStrictEqual(GUIDANCE_FULL);
        expect(yield* add(BRUNO_CTX, { storyId: story.id, gate: BRUNO_GATE })).toStrictEqual(
          Exit.void,
        );
        expect(yield* guidanceOf(story.id)).toHaveLength(14);

        expect(yield* add(BRUNO_CTX, { storyId: wordy.id, text: FULL_LINE })).toStrictEqual(
          Exit.void,
        );
        expect(yield* add(BRUNO_CTX, { storyId: wordy.id, text: "Keep it short" })).toStrictEqual(
          GUIDANCE_FULL,
        );
        expect(yield* guidanceOf(wordy.id)).toHaveLength(4);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] stories.editGuidance", () => {
  it.effect(
    "hands an edited agent line to the editor and keeps a person's line theirs",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const agentLine = yield* seedStoryGuidance({ storyId: story.id });
        const personLine = yield* seedStoryGuidance({
          storyId: story.id,
          authorKind: "person",
          authorMemberId: FABIA_MEMBER_ID,
        });

        expect(
          yield* edit(FABIA_CTX, agentLine.id, "  Lead with who it's waiting on "),
        ).toStrictEqual(Exit.succeed({ changed: true }));
        expect(yield* guidanceRow(agentLine.id)).toMatchObject({
          text: "Lead with who it's waiting on",
          authorKind: "person",
          authorMemberId: FABIA_MEMBER_ID,
          editedByMemberId: FABIA_MEMBER_ID,
          editedAt: expect.any(Date),
          status: "active",
        });
        expect(yield* edit(BRUNO_CTX, agentLine.id, "Lead with who it's waiting on")).toStrictEqual(
          Exit.succeed({ changed: false }),
        );

        expect(yield* edit(BRUNO_CTX, personLine.id, "Keep it short")).toStrictEqual(
          Exit.succeed({ changed: true }),
        );
        expect(yield* guidanceRow(personLine.id)).toMatchObject({
          text: "Keep it short",
          authorKind: "person",
          authorMemberId: FABIA_MEMBER_ID,
          editedByMemberId: BRUNO_MEMBER_ID,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "holds a growing edit to the gate's 1200 characters and always lets a line shrink",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();

        yield* seedStoryGuidance({ storyId: story.id, text: FULL_LINE });
        yield* seedStoryGuidance({ storyId: story.id, text: FULL_LINE });
        yield* seedStoryGuidance({ storyId: story.id, text: "x".repeat(300) });
        yield* seedStoryGuidance({ storyId: story.id, text: FULL_LINE, gate: BRUNO_GATE });

        const line = yield* seedStoryGuidance({ storyId: story.id, text: "y".repeat(100) });

        expect(yield* edit(BRUNO_CTX, line.id, "y".repeat(101))).toStrictEqual(GUIDANCE_FULL);
        expect((yield* guidanceRow(line.id)).text).toBe("y".repeat(100));
        expect(yield* edit(BRUNO_CTX, line.id, "y".repeat(50))).toStrictEqual(
          Exit.succeed({ changed: true }),
        );
        expect(yield* edit(BRUNO_CTX, line.id, "y".repeat(100))).toStrictEqual(
          Exit.succeed({ changed: true }),
        );
        expect((yield* guidanceRow(line.id)).text).toBe("y".repeat(100));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "retires a line once and refuses retired, gated and other-workspace lines",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const line = yield* seedStoryGuidance({ storyId: story.id });
        const gatedLine = yield* seedStoryGuidance({ storyId: story.id, gate: BRUNO_GATE });
        const outsider = yield* sandboxBrunoCtx;

        expect(yield* edit(outsider, line.id, "Keep it short")).toStrictEqual(LINE_UNAVAILABLE);
        expect(yield* retire(FABIA_CTX, gatedLine.id)).toStrictEqual(LINE_UNAVAILABLE);
        expect(yield* retire(FABIA_CTX, line.id)).toStrictEqual(Exit.succeed({ changed: true }));
        expect(yield* guidanceRow(line.id)).toMatchObject({
          status: "retired",
          retiredReason: STORY_GUIDANCE_PERSON_RETIRED_REASON,
          editedByMemberId: FABIA_MEMBER_ID,
          authorKind: "agent",
        });
        expect(yield* edit(BRUNO_CTX, line.id, "Keep it short")).toStrictEqual(LINE_UNAVAILABLE);
        expect(yield* retire(BRUNO_CTX, line.id)).toStrictEqual(LINE_UNAVAILABLE);
        expect((yield* guidanceRow(gatedLine.id)).status).toBe("active");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
