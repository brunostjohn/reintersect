import type { Prisma } from "@reintersect/database";
import type { StoryAgentRunError, StoryAgentRunRecord } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import { STORY_AGENT_RUN_SELECT } from "./types.ts";

type StoryAgentRunState = StoryAgentRunRecord["state"];

export const STORY_OPEN_RUN_STATES: ReadonlyArray<StoryAgentRunState> = [
  "queued",
  "gathering",
  "streaming",
];

export const loadStoryAgentRun = Effect.fn("stories.interactive.loadRun")(function* (
  runId: string,
) {
  const db = yield* PrismaService;

  const run = yield* db.storyAgentRun.findUnique({
    where: { id: runId },
    select: STORY_AGENT_RUN_SELECT,
  });

  return Option.fromNullable(run);
});

interface MoveRunOptions {
  readonly runId: string;
  readonly from: ReadonlyArray<StoryAgentRunState>;
  readonly to: StoryAgentRunState;
}

const moveRun = Effect.fn("stories.interactive.moveRun")(function* ({
  runId,
  from,
  to,
}: MoveRunOptions) {
  const db = yield* PrismaService;

  const moved = yield* db.storyAgentRun.updateMany({
    where: { id: runId, state: { in: [...from] } },
    data: { state: to },
  });

  return moved.count > 0;
});

export const claimRun = (runId: string) => moveRun({ runId, from: ["queued"], to: "gathering" });

export const markStreaming = (runId: string) =>
  moveRun({ runId, from: ["gathering"], to: "streaming" });

export const requeueRun = (runId: string) =>
  moveRun({ runId, from: ["gathering", "streaming"], to: "queued" });

export const supersedeRun = (runId: string) =>
  moveRun({ runId, from: ["applied"], to: "superseded" });

export interface SettleUndoOptions {
  readonly runId: string;
  readonly state: "undone" | "undoConflict";
}

export const settleUndo = ({ runId, state }: SettleUndoOptions) =>
  moveRun({ runId, from: ["applied"], to: state });

export interface SettleEndedOptions {
  readonly runId: string;
  readonly state: "empty" | "failed";
  readonly error: Option.Option<StoryAgentRunError>;
}

export const settleEnded = Effect.fn("stories.interactive.settleEnded")(function* ({
  runId,
  state,
  error,
}: SettleEndedOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const moved = yield* db.storyAgentRun.updateMany({
    where: { id: runId, state: { in: [...STORY_OPEN_RUN_STATES] } },
    data: { state, error: Option.getOrNull(error), finishedAt: new Date(now) },
  });

  return moved.count > 0;
});

export interface SettleAppliedOptions {
  readonly run: StoryAgentRunRecord;
  readonly segmentBlockIds: ReadonlyArray<string>;
  readonly writeIds: ReadonlyArray<string>;
  readonly touched: ReadonlyArray<string>;
}

export const settleApplied = Effect.fn("stories.interactive.settleApplied")(function* ({
  run,
  segmentBlockIds,
  writeIds,
  touched,
}: SettleAppliedOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const moved = yield* db.storyAgentRun.updateMany({
    where: { id: run.id, state: { in: ["gathering", "streaming"] } },
    data: {
      state: "applied",
      segmentBlockIds: [...segmentBlockIds],
      writeIds: [...writeIds],
      error: null,
      finishedAt: new Date(now),
    },
  });
  const blocks = Array.dedupe(touched);
  const supersedes = moved.count > 0 && Array.isNonEmptyReadonlyArray(blocks);
  const competing = {
    storyId: run.storyId,
    id: { not: run.id },
    createdAt: { lte: run.createdAt },
    settledAt: null,
    OR: [
      { promptBlockId: { in: blocks } },
      { segmentBlockIds: { hasSome: blocks } },
      ...Array.map(blocks, (blockId) => ({ anchor: { path: ["blockId"], equals: blockId } })),
    ],
  } satisfies Prisma.StoryAgentRunWhereInput;
  const interrupted = yield* Effect.if(supersedes, {
    onTrue: () =>
      db.storyAgentRun.updateManyAndReturn({
        where: { ...competing, state: { in: [...STORY_OPEN_RUN_STATES] } },
        data: { state: "superseded" },
        select: { id: true },
      }),
    onFalse: () => Effect.succeed(Array.empty<{ readonly id: string }>()),
  });
  const replaced = yield* Effect.if(supersedes, {
    onTrue: () =>
      db.storyAgentRun.updateMany({
        where: { ...competing, state: "applied" },
        data: { state: "superseded" },
      }),
    onFalse: () => Effect.succeed({ count: 0 }),
  });

  yield* Effect.annotateCurrentSpan({
    "stories.interactive.applied": moved.count > 0,
    "stories.interactive.superseded": interrupted.length + replaced.count,
  });

  return {
    applied: moved.count > 0,
    interruptedRunIds: Array.map(interrupted, ({ id }) => id),
  };
});
