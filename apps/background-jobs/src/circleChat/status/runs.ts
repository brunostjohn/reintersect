import type { TaskOutcomeKind } from "#ai/taskOutcome";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { scheduleStatusEventForPosts } from "#circleChat/status/schedule";

type RunState = "started" | "succeeded" | "failed";

interface RunEventOptions {
  readonly runId: string;
  readonly postId: string;
  readonly state: RunState;
  readonly atMs: number;
}

const scheduleRunEvent = ({ runId, postId, state, atMs }: RunEventOptions) =>
  scheduleStatusEventForPosts({
    postIds: [postId],
    event: { _tag: "Run", runId, state },
    atMs,
  }).pipe(
    logAndIgnoreFailure({
      label: "Couldn't schedule the conversation status for an agent run",
      context: { runId, postId, state },
    }),
  );

export interface RunStartedOptions {
  readonly runId: string;
  readonly postId: string;
  readonly atMs: number;
}

export const scheduleRunStarted = (options: RunStartedOptions) =>
  scheduleRunEvent({ ...options, state: "started" });

export interface RunFinishedStateOptions {
  readonly failed: boolean;
  readonly outcome: Option.Option<TaskOutcomeKind>;
}

export const runFinishedState = ({ failed, outcome }: RunFinishedStateOptions) =>
  failed
    ? Option.some<RunState>("failed")
    : Option.map(outcome, (kind): RunState => (kind === "complete" ? "succeeded" : "failed"));

export interface RunFinishedOptions extends RunFinishedStateOptions {
  readonly runId: string;
  readonly postId: string | null;
  readonly atMs: number;
}

export const scheduleRunFinished = ({ runId, postId, atMs, ...finished }: RunFinishedOptions) =>
  Effect.transposeMapOption(
    Option.all({ postId: Option.fromNullable(postId), state: runFinishedState(finished) }),
    ({ postId: runPostId, state }) => scheduleRunEvent({ runId, postId: runPostId, state, atMs }),
  );

export interface RunAbandonedOptions {
  readonly runId: string;
  readonly atMs: number;
}

export const scheduleRunAbandoned = Effect.fn("circleChat.status.runAbandoned")(
  function* ({ runId, atMs }: RunAbandonedOptions) {
    const db = yield* PrismaService;

    const run = yield* db.memberAgentConversation.findUnique({
      where: { id: runId },
      select: { purpose: true, initiatedFromPostId: true },
    });
    const postId = Option.flatMap(
      Option.filter(Option.fromNullable(run), ({ purpose }) => purpose === "execute"),
      ({ initiatedFromPostId }) => Option.fromNullable(initiatedFromPostId),
    );

    yield* Effect.transposeMapOption(postId, (runPostId) =>
      scheduleRunEvent({ runId, postId: runPostId, state: "failed", atMs }),
    );
  },
  logAndIgnoreFailure({ label: "Couldn't schedule the conversation status for an abandoned run" }),
);
