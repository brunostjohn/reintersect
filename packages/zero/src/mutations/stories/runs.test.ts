import type { StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import {
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  runTransaction,
  STORY_SEED_TIME,
  sandboxBrunoCtx,
  seedStory,
  seedStoryRun,
} from "#__test__/index";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { STORY_GATE_REFUSED_MESSAGE, STORY_UNAVAILABLE_MESSAGE } from "#mutations/stories/access";
import { storyRunClientMutators } from "#mutations/stories/runs";

type Ctx = typeof BRUNO_CTX;

const PASSAGE: StoryPassageAnchor = {
  blockId: "block-now",
  exact: "waiting on review",
  prefix: "The app is ",
  suffix: ".",
  start: 11,
};

const GATE_REFUSED = Exit.fail(new NotAllowedException({ message: STORY_GATE_REFUSED_MESSAGE }));

const RUN_UNAVAILABLE = Exit.fail(
  new NotAllowedException({ message: "That run isn't available." }),
);

const ask = (ctx: Ctx, storyId: string, gate: StoryGate | null) =>
  runMutator(storyRunClientMutators.ask, {
    args: {
      runId: createId(),
      storyId,
      blockId: "prompt-block",
      prompt: "  Add the launch date  ",
      gate,
      createdAt: STORY_SEED_TIME,
    },
    ctx,
  }).pipe(Effect.exit);

const steer = (ctx: Ctx, storyId: string, gate: StoryGate | null) =>
  runMutator(storyRunClientMutators.steer, {
    args: {
      runId: createId(),
      storyId,
      anchor: PASSAGE,
      instruction: "Say who it's waiting on",
      gate,
      createdAt: STORY_SEED_TIME,
    },
    ctx,
  }).pipe(Effect.exit);

const runsOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyAgentRun.findMany({ where: { storyId }, orderBy: { attempt: "asc" } }),
  );

const runRow = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.storyAgentRun.findUniqueOrThrow({ where: { id } }));

describe("[zero.client] stories.ask and stories.steer", () => {
  it.effect(
    "queues a prompt run carrying the gate of the block it was asked in",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const gate = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);
        const outsider = yield* sandboxBrunoCtx;

        expect(yield* ask(AUSTIN_CTX, story.id, gate)).toStrictEqual(GATE_REFUSED);
        expect(yield* ask(outsider, story.id, null)).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE })),
        );
        expect(yield* ask(BRUNO_CTX, story.id, gate)).toStrictEqual(Exit.void);
        expect(yield* runsOf(story.id)).toMatchObject([
          {
            memberId: BRUNO_MEMBER_ID,
            kind: "prompt",
            state: "queued",
            promptBlockId: "prompt-block",
            instruction: "Add the launch date",
            attempt: 1,
            gateKind: "pair",
            gateKey: gate,
            gatePairAId: BRUNO_MEMBER_ID,
            gatePairBId: FABIA_MEMBER_ID,
            gateTeamId: null,
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "queues a steer on a passage behind a gate the caller passes",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const gate = memberStoryGate(FABIA_MEMBER_ID);

        expect(yield* steer(BRUNO_CTX, story.id, gate)).toStrictEqual(GATE_REFUSED);
        expect(yield* steer(FABIA_CTX, story.id, gate)).toStrictEqual(Exit.void);
        expect(yield* runsOf(story.id)).toMatchObject([
          {
            memberId: FABIA_MEMBER_ID,
            kind: "steer",
            state: "queued",
            anchor: PASSAGE,
            instruction: "Say who it's waiting on",
            gateKind: "member",
            gateMemberId: FABIA_MEMBER_ID,
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] stories.undoRun", () => {
  it.effect(
    "asks to undo only the caller's own applied run",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const applied = yield* seedStoryRun({
          storyId: story.id,
          memberId: BRUNO_MEMBER_ID,
          state: "applied",
        });
        const queued = yield* seedStoryRun({ storyId: story.id, memberId: BRUNO_MEMBER_ID });
        const undo = (ctx: Ctx, runId: string) =>
          runTransaction(storyRunClientMutators.undoRun.effect({ args: { runId }, ctx })).pipe(
            Effect.exit,
          );

        expect(yield* undo(FABIA_CTX, applied.id)).toStrictEqual(RUN_UNAVAILABLE);
        expect(yield* undo(BRUNO_CTX, queued.id)).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "That run can't be undone now." })),
        );
        expect(yield* undo(BRUNO_CTX, applied.id)).toStrictEqual(Exit.succeed({ changed: true }));
        expect((yield* runRow(applied.id)).undoRequestedAt).toBeInstanceOf(Date);
        expect(yield* undo(BRUNO_CTX, applied.id)).toStrictEqual(Exit.succeed({ changed: false }));
        expect((yield* runRow(applied.id)).state).toBe("applied");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] stories.retryRun", () => {
  it.effect(
    "queues one retry of the caller's own finished run with the same gate",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const gate = circleStoryGate(BRUNO_TEAM_ID);
        const failed = yield* seedStoryRun({
          storyId: story.id,
          memberId: BRUNO_MEMBER_ID,
          state: "failed",
          gate,
        });
        const retry = (ctx: Ctx, runId: string) =>
          runMutator(storyRunClientMutators.retryRun, {
            args: { runId, newRunId: createId() },
            ctx,
          }).pipe(Effect.exit);

        expect(yield* retry(FABIA_CTX, failed.id)).toStrictEqual(RUN_UNAVAILABLE);
        expect(yield* retry(BRUNO_CTX, failed.id)).toStrictEqual(Exit.void);
        expect(yield* runsOf(story.id)).toMatchObject([
          { id: failed.id, state: "failed", attempt: 1 },
          {
            memberId: BRUNO_MEMBER_ID,
            kind: "prompt",
            state: "queued",
            promptBlockId: "prompt-block",
            instruction: "Add the launch date",
            retryOfRunId: failed.id,
            attempt: 2,
            gateKind: "circle",
            gateKey: gate,
            gateTeamId: BRUNO_TEAM_ID,
          },
        ]);
        expect(yield* retry(BRUNO_CTX, failed.id)).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "That run was already tried again.",
              entityName: "storyAgentRun",
            }),
          ),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses to retry a run that is still going",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const queued = yield* seedStoryRun({ storyId: story.id, memberId: BRUNO_MEMBER_ID });

        expect(
          yield* runMutator(storyRunClientMutators.retryRun, {
            args: { runId: queued.id, newRunId: createId() },
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit),
        ).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "That run can't be tried again now." })),
        );
        expect(yield* runsOf(story.id)).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] stories.settleRun", () => {
  it.effect(
    "settles only the caller's own runs behind gates they still pass",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const run = yield* seedStoryRun({
          storyId: story.id,
          memberId: BRUNO_MEMBER_ID,
          state: "applied",
        });
        const gatedRun = yield* seedStoryRun({
          storyId: story.id,
          memberId: FABIA_MEMBER_ID,
          state: "applied",
          gate: circleStoryGate(BRUNO_TEAM_ID),
        });
        const settle = (ctx: Ctx, runId: string) =>
          runTransaction(storyRunClientMutators.settleRun.effect({ args: { runId }, ctx })).pipe(
            Effect.exit,
          );

        expect(yield* settle(FABIA_CTX, run.id)).toStrictEqual(RUN_UNAVAILABLE);
        expect(yield* settle(FABIA_CTX, gatedRun.id)).toStrictEqual(RUN_UNAVAILABLE);
        expect(yield* settle(BRUNO_CTX, run.id)).toStrictEqual(Exit.succeed({ changed: true }));
        expect((yield* runRow(run.id)).settledAt).toBeInstanceOf(Date);
        expect(yield* settle(BRUNO_CTX, run.id)).toStrictEqual(Exit.succeed({ changed: false }));
        expect((yield* runRow(gatedRun.id)).settledAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
