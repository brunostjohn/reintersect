import type { StatusPhase } from "@reintersect/chat-structuring/contract";
import type { StatusState } from "@reintersect/chat-structuring/status";
import type { TaskOutcomeKind } from "#ai/taskOutcome";
import type { CardState } from "#circleChat/cards/types";
import { PrismaService } from "@reintersect/database";
import { githubPullRequestRef } from "@reintersect/effect/schema";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, HashSet, Option } from "effect";
import { statusStateOf } from "#circleChat/cards/status";
import { scheduleStatusEventForPosts } from "#circleChat/status/schedule";
import { linkedPullRequests } from "#circleChat/status/work";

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

export const runWorkId = (runId: string) => `run:${runId}`;

export const pullRequestWorkId = (reference: string) => `pr:${reference}`;

const runPullRequestRefs = Effect.fn("circleChat.status.runPullRequestRefs")(function* (
  runId: string,
) {
  const db = yield* PrismaService;

  const repositories = yield* db.memberAgentConversationCodingRepository.findMany({
    where: { sandbox: { conversationId: runId }, pullRequestNumber: { not: null } },
    select: { owner: true, name: true, pullRequestNumber: true },
  });

  return HashSet.fromIterable(
    Array.filterMap(repositories, ({ owner, name, pullRequestNumber }) =>
      Option.map(Option.fromNullable(pullRequestNumber), (number) =>
        githubPullRequestRef({ repositoryFullName: `${owner}/${name}`, number }).toLowerCase(),
      ),
    ),
  );
});

export interface FinishedRunStatusOptions {
  readonly card: CardState;
  readonly postId: string;
  readonly runId: string;
}

export const finishedRunStatus = Effect.fn("circleChat.status.finishedRun")(function* ({
  card,
  postId,
  runId,
}: FinishedRunStatusOptions) {
  const db = yield* PrismaService;

  const [entry, runRefs, linked, otherRuns] = yield* Effect.all(
    [
      db.conversationStatusChange
        .findFirst({
          where: {
            postId,
            toPhase: "doing",
            OR: [{ fromPhase: null }, { fromPhase: { not: "doing" } }],
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { fromPhase: true, cause: true },
        })
        .pipe(Effect.map(Option.fromNullable)),
      runPullRequestRefs(runId),
      linkedPullRequests(postId),
      db.memberAgentConversation.findMany({
        where: {
          id: { not: runId },
          initiatedFromPostId: postId,
          purpose: "execute",
          parentId: null,
          archivedAt: null,
          state: {
            is: {
              OR: [{ ongoingStreamId: { not: null } }, { generationRequestedAt: { not: null } }],
            },
          },
        },
        select: { id: true },
      }),
    ],
    { concurrency: "unbounded" },
  );

  const pullRequests = Array.filter(linked, ({ reference }) =>
    HashSet.has(runRefs, reference.toLowerCase()),
  );
  const started = Option.exists(entry, ({ cause }) => cause === "run_started");
  const shipped = Array.some(pullRequests, ({ state }) => state === "merged");
  const before = Option.getOrElse(
    Option.flatMap(entry, ({ fromPhase }) => Option.fromNullable(fromPhase)),
    (): StatusPhase => "discussing",
  );

  return {
    ...statusStateOf(card),
    openWork: [
      ...Array.filter([runWorkId(runId)], () => started),
      ...Array.map(otherRuns, ({ id }) => runWorkId(id)),
      ...Array.filterMap(pullRequests, ({ reference, state }) =>
        Option.liftPredicate(pullRequestWorkId(reference), () => state === "open"),
      ),
    ],
    resumePhase: shipped ? "done" : before,
  } satisfies StatusState;
});
