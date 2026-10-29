import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, BRUNO_TEAM_ID, PrismaService } from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { STORY_GATE_REFUSED_MESSAGE } from "@reintersect/zero/mutations";
import { Clock, Duration, Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  seedStory,
  seedStoryRun,
} from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { storyRunServerMutators } from "#mutations/server/stories/runs";
import {
  runStoryMutation,
  type StoryPassageRun,
  storyEvents,
  storyJobs,
  storyLabelsOf,
  storyPassagesTest,
} from "#mutations/server/stories/testFixtures";

const AGENT_RUN_JOB = "run-story-agent-request";

const BRUNO_GATE = circleStoryGate(BRUNO_TEAM_ID);

const GATE_REFUSED = Exit.fail(new NotAllowedException({ message: STORY_GATE_REFUSED_MESSAGE }));

const UNDO_CLOSED = Exit.fail(
  new NotAllowedException({ message: "That run can't be undone now." }),
);

const PROMPT = "Add the launch date and who signed it off";

const STEER_INSTRUCTION = "Say it more plainly";

const runsFor = (storyId: string): ReadonlyArray<StoryPassageRun> => [
  { storyId, blockId: "block-launch", gate: null, text: "The app ships Friday." },
  { storyId, blockId: "block-pricing", gate: BRUNO_GATE, text: "Pricing moves to annual plans." },
];

interface AskOptions {
  readonly runId: string;
  readonly storyId: string;
  readonly blockId: string;
  readonly gate: StoryGate | null;
}

const ask = ({ runId, storyId, blockId, gate }: AskOptions) =>
  Effect.flatMap(Clock.currentTimeMillis, (createdAt) =>
    storyRunServerMutators.ask.effect({
      args: { runId, storyId, blockId, prompt: PROMPT, gate, createdAt },
      ctx: BRUNO_CTX,
    }),
  );

interface SteerOptions {
  readonly runId: string;
  readonly storyId: string;
  readonly anchor: StoryPassageAnchor;
  readonly gate: StoryGate | null;
}

const steer = ({ runId, storyId, anchor, gate }: SteerOptions) =>
  Effect.flatMap(Clock.currentTimeMillis, (createdAt) =>
    storyRunServerMutators.steer.effect({
      args: { runId, storyId, anchor, instruction: STEER_INSTRUCTION, gate, createdAt },
      ctx: BRUNO_CTX,
    }),
  );

const undo = (runId: string) =>
  storyRunServerMutators.undoRun.effect({ args: { runId }, ctx: BRUNO_CTX });

const finishRun = Effect.fn("test.finishRun")(function* (runId: string, agoMinutes: number) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* db.storyAgentRun.update({
    where: { id: runId },
    data: { finishedAt: new Date(now - Duration.toMillis(Duration.minutes(agoMinutes))) },
  });
});

describe("[zero.server] stories.ask", () => {
  it.live(
    "records the prompt steer in the transaction and schedules the run only after commit",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const runId = createId();

        const scheduledInside = yield* runInServerTransaction(
          ask({ runId, storyId: story.id, blockId: "block-pricing", gate: BRUNO_GATE }).pipe(
            Effect.zipRight(storyJobs(AGENT_RUN_JOB)),
          ),
        ).pipe(Effect.provide(storyPassagesTest(runsFor(story.id))));
        const { steers } = yield* storyLabelsOf(story.id);
        const events = yield* storyEvents("story_agent_asked");

        expect(scheduledInside).toStrictEqual([]);
        expect(yield* storyJobs(AGENT_RUN_JOB)).toMatchObject([
          { payload: { runId, action: "run" }, idempotencyKey: `${runId}-run` },
        ]);
        expect(steers).toMatchObject([
          {
            kind: "prompt",
            runId,
            blockId: "block-pricing",
            instruction: PROMPT,
            gateKey: BRUNO_GATE,
            memberId: BRUNO_MEMBER_ID,
          },
        ]);
        expect(events).toMatchObject([{ story_id: story.id, run_id: runId, gated: true }]);
        expect(JSON.stringify(events)).not.toContain(PROMPT);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "refuses a claimed gate that isn't the block's gate or a block that doesn't exist, and schedules nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const story = yield* seedStory();
        const runs = runsFor(story.id);

        expect(
          yield* runStoryMutation(
            ask({ runId: createId(), storyId: story.id, blockId: "block-pricing", gate: null }),
            runs,
          ),
        ).toStrictEqual(GATE_REFUSED);
        expect(
          yield* runStoryMutation(
            ask({ runId: createId(), storyId: story.id, blockId: "block-gone", gate: null }),
            runs,
          ),
        ).toStrictEqual(GATE_REFUSED);
        expect(yield* db.storyAgentRun.count({ where: { storyId: story.id } })).toBe(0);
        expect((yield* storyLabelsOf(story.id)).steers).toStrictEqual([]);
        expect(yield* storyJobs(AGENT_RUN_JOB)).toStrictEqual([]);
        expect(yield* storyEvents("story_agent_asked")).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] stories.steer", () => {
  it.live(
    "stores the canonical anchor on the run and the highlight steer, then schedules the run",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const story = yield* seedStory();
        const runId = createId();
        const anchor = {
          blockId: "block-launch",
          exact: "ships Friday",
          prefix: "",
          suffix: "",
          start: 0,
        };

        expect(
          yield* runStoryMutation(
            steer({ runId, storyId: story.id, anchor, gate: null }),
            runsFor(story.id),
          ),
        ).toStrictEqual(Exit.void);
        expect(yield* db.storyAgentRun.findUnique({ where: { id: runId } })).toMatchObject({
          kind: "steer",
          anchor: { blockId: "block-launch", start: 8, prefix: "The app ", suffix: "." },
        });
        expect((yield* storyLabelsOf(story.id)).steers).toMatchObject([
          {
            kind: "highlight",
            runId,
            blockId: "block-launch",
            anchor: { start: 8, exact: "ships Friday" },
            gateKey: "story",
          },
        ]);
        expect(yield* storyJobs(AGENT_RUN_JOB)).toMatchObject([
          { payload: { runId, action: "run" } },
        ]);

        const events = yield* storyEvents("story_steered");

        expect(events).toMatchObject([{ story_id: story.id, run_id: runId, gated: false }]);
        expect(JSON.stringify(events)).not.toContain(STEER_INSTRUCTION);
        expect(JSON.stringify(events)).not.toContain("Friday");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "refuses a passage claimed as ungated when it sits in a private section",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const anchor = {
          blockId: "block-pricing",
          exact: "annual plans",
          prefix: "",
          suffix: "",
          start: 17,
        };

        expect(
          yield* runStoryMutation(
            steer({ runId: createId(), storyId: story.id, anchor, gate: null }),
            runsFor(story.id),
          ),
        ).toStrictEqual(GATE_REFUSED);
        expect(yield* storyJobs(AGENT_RUN_JOB)).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] stories.undoRun", () => {
  it.live(
    "undoes a run inside the 15 minute window and refuses older or superseded runs",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const recent = yield* seedStoryRun({
          storyId: story.id,
          memberId: BRUNO_MEMBER_ID,
          state: "applied",
        });
        const old = yield* seedStoryRun({
          storyId: story.id,
          memberId: BRUNO_MEMBER_ID,
          state: "applied",
        });
        const superseded = yield* seedStoryRun({
          storyId: story.id,
          memberId: BRUNO_MEMBER_ID,
          state: "superseded",
        });

        yield* finishRun(recent.id, 5);
        yield* finishRun(old.id, 16);
        yield* finishRun(superseded.id, 1);

        expect(yield* runStoryMutation(undo(recent.id))).toStrictEqual(Exit.void);
        expect(yield* runStoryMutation(undo(old.id))).toStrictEqual(UNDO_CLOSED);
        expect(yield* runStoryMutation(undo(superseded.id))).toStrictEqual(UNDO_CLOSED);
        expect(yield* storyJobs(AGENT_RUN_JOB)).toMatchObject([
          { payload: { runId: recent.id, action: "undo" } },
        ]);
        expect(yield* runStoryMutation(undo(recent.id))).toStrictEqual(Exit.void);
        expect(yield* storyJobs(AGENT_RUN_JOB)).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

interface SeedSteerRunOptions {
  readonly storyId: string;
  readonly anchor: StoryPassageAnchor;
  readonly state?: "applied" | "failed";
}

const seedSteerRun = Effect.fn("test.seedSteerRun")(function* ({
  storyId,
  anchor,
  state = "failed",
}: SeedSteerRunOptions) {
  const db = yield* PrismaService;

  return yield* db.storyAgentRun.create({
    data: {
      storyId,
      memberId: BRUNO_MEMBER_ID,
      kind: "steer",
      state,
      anchor,
      instruction: STEER_INSTRUCTION,
      segmentBlockIds: state === "applied" ? [anchor.blockId] : [],
    },
  });
});

interface SeedAppliedPromptRunOptions {
  readonly storyId: string;
  readonly gate: StoryGate | null;
  readonly segmentBlockIds: ReadonlyArray<string>;
}

const seedAppliedPromptRun = Effect.fn("test.seedAppliedPromptRun")(function* ({
  storyId,
  gate,
  segmentBlockIds,
}: SeedAppliedPromptRunOptions) {
  const db = yield* PrismaService;

  const run = yield* seedStoryRun({ storyId, memberId: BRUNO_MEMBER_ID, state: "applied", gate });

  yield* db.storyAgentRun.update({
    where: { id: run.id },
    data: { segmentBlockIds: [...segmentBlockIds] },
  });

  return run;
});

const retry = (runId: string, newRunId: string) =>
  storyRunServerMutators.retryRun.effect({ args: { runId, newRunId }, ctx: BRUNO_CTX });

const promptBlock = (storyId: string, gate: StoryGate | null): StoryPassageRun => ({
  storyId,
  blockId: "prompt-block",
  gate,
  text: "Add the launch date here.",
});

describe("[zero.server] stories.retryRun", () => {
  it.live(
    "re-checks an ask run's block gate, records a retried prompt steer and schedules the new run",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const failed = yield* seedStoryRun({
          storyId: story.id,
          memberId: BRUNO_MEMBER_ID,
          state: "failed",
        });
        const newRunId = createId();

        expect(
          yield* runStoryMutation(retry(failed.id, newRunId), [promptBlock(story.id, null)]),
        ).toStrictEqual(Exit.void);
        expect(yield* storyJobs(AGENT_RUN_JOB)).toMatchObject([
          { payload: { runId: newRunId, action: "run" } },
        ]);
        expect((yield* storyLabelsOf(story.id)).steers).toMatchObject([
          {
            kind: "prompt",
            runId: newRunId,
            blockId: "prompt-block",
            instruction: "Add the launch date",
            gateKey: "story",
            outcome: "retried",
          },
        ]);
        expect(yield* storyEvents("story_run_retried")).toMatchObject([
          { story_id: story.id, run_id: newRunId, attempt: 2 },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "refuses to retry an ask run whose block became private since it was asked",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const story = yield* seedStory();
        const failed = yield* seedStoryRun({
          storyId: story.id,
          memberId: BRUNO_MEMBER_ID,
          state: "failed",
        });

        expect(
          yield* runStoryMutation(retry(failed.id, createId()), [
            promptBlock(story.id, BRUNO_GATE),
          ]),
        ).toStrictEqual(GATE_REFUSED);
        expect(yield* db.storyAgentRun.count({ where: { retryOfRunId: failed.id } })).toBe(0);
        expect((yield* storyLabelsOf(story.id)).steers).toStrictEqual([]);
        expect(yield* storyJobs(AGENT_RUN_JOB)).toStrictEqual([]);
        expect(yield* storyEvents("story_run_retried")).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "re-checks a steer run's passage, records a retried highlight with the canonical anchor and refuses one that became private",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const launch = yield* seedSteerRun({
          storyId: story.id,
          anchor: {
            blockId: "block-launch",
            exact: "ships Friday",
            prefix: "",
            suffix: "",
            start: 0,
          },
        });
        const pricing = yield* seedSteerRun({
          storyId: story.id,
          anchor: {
            blockId: "block-pricing",
            exact: "annual plans",
            prefix: "",
            suffix: "",
            start: 17,
          },
        });
        const newRunId = createId();

        expect(
          yield* runStoryMutation(retry(launch.id, newRunId), runsFor(story.id)),
        ).toStrictEqual(Exit.void);
        expect(
          yield* runStoryMutation(retry(pricing.id, createId()), runsFor(story.id)),
        ).toStrictEqual(GATE_REFUSED);
        expect((yield* storyLabelsOf(story.id)).steers).toMatchObject([
          {
            kind: "highlight",
            runId: newRunId,
            blockId: "block-launch",
            anchor: { start: 8, exact: "ships Friday", prefix: "The app " },
            instruction: STEER_INSTRUCTION,
            gateKey: "story",
            outcome: "retried",
          },
        ]);
        expect(yield* storyJobs(AGENT_RUN_JOB)).toMatchObject([
          { payload: { runId: newRunId, action: "run" } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "re-checks an applied ask run against the passage it wrote, since its prompt is gone",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const applied = yield* seedAppliedPromptRun({
          storyId: story.id,
          gate: null,
          segmentBlockIds: ["block-launch"],
        });
        const newRunId = createId();

        expect(
          yield* runStoryMutation(retry(applied.id, newRunId), runsFor(story.id)),
        ).toStrictEqual(Exit.void);
        expect((yield* storyLabelsOf(story.id)).steers).toMatchObject([
          {
            kind: "prompt",
            runId: newRunId,
            blockId: "prompt-block",
            gateKey: "story",
            outcome: "retried",
          },
        ]);
        expect(yield* storyJobs(AGENT_RUN_JOB)).toMatchObject([
          { payload: { runId: newRunId, action: "run" } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "refuses Try again on an applied ask run whose passage went private or disappeared",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const story = yield* seedStory();
        const narrowed = yield* seedAppliedPromptRun({
          storyId: story.id,
          gate: null,
          segmentBlockIds: ["block-launch", "block-pricing"],
        });
        const missing = yield* seedAppliedPromptRun({
          storyId: story.id,
          gate: null,
          segmentBlockIds: ["block-gone"],
        });

        expect(
          yield* runStoryMutation(retry(narrowed.id, createId()), runsFor(story.id)),
        ).toStrictEqual(GATE_REFUSED);
        expect(
          yield* runStoryMutation(retry(missing.id, createId()), runsFor(story.id)),
        ).toStrictEqual(GATE_REFUSED);
        expect(
          yield* db.storyAgentRun.count({
            where: { retryOfRunId: { in: [narrowed.id, missing.id] } },
          }),
        ).toBe(0);
        expect(yield* storyJobs(AGENT_RUN_JOB)).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "re-checks an applied Steer run against the block it rewrote, not the words it replaced",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const applied = yield* seedSteerRun({
          storyId: story.id,
          state: "applied",
          anchor: {
            blockId: "block-launch",
            exact: "ships next month",
            prefix: "",
            suffix: "",
            start: 8,
          },
        });
        const pricing = yield* seedSteerRun({
          storyId: story.id,
          state: "applied",
          anchor: {
            blockId: "block-pricing",
            exact: "monthly plans",
            prefix: "",
            suffix: "",
            start: 17,
          },
        });
        const newRunId = createId();

        expect(
          yield* runStoryMutation(retry(applied.id, newRunId), runsFor(story.id)),
        ).toStrictEqual(Exit.void);
        expect(
          yield* runStoryMutation(retry(pricing.id, createId()), runsFor(story.id)),
        ).toStrictEqual(GATE_REFUSED);
        expect((yield* storyLabelsOf(story.id)).steers).toMatchObject([
          {
            kind: "highlight",
            runId: newRunId,
            blockId: "block-launch",
            anchor: { exact: "ships next month", start: 8 },
            gateKey: "story",
            outcome: "retried",
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
