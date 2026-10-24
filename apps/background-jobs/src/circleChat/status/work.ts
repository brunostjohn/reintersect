import type { Prisma } from "@reintersect/database";
import type { ConversationStatusEvent } from "#circleChat/status/schema";
import { PrismaService } from "@reintersect/database";
import {
  ConnectorResourceGithubPullRequestDetailsSchema,
  ConnectorResourceLinearIssueDetailsSchema,
} from "@reintersect/effect/schema";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { scheduleStatusEventForPosts } from "#circleChat/status/schedule";
import { statusEventId } from "#circleChat/status/schema";

const PULL_REQUEST_PREFIX = "github:pr:";
const LINEAR_ISSUE_PREFIX = "linear:issue:";

const PullRequestStateSchema = Schema.Literal("open", "closed", "merged");

const LinearStateTypeSchema = Schema.Literal("started", "completed", "canceled", "duplicate");

const LINEAR_WORK_STATES = {
  started: "in_progress",
  completed: "done",
  canceled: "canceled",
  duplicate: "canceled",
} as const satisfies Record<typeof LinearStateTypeSchema.Type, "in_progress" | "done" | "canceled">;

const LINKED_BINDINGS = ["post", "tool", "write_back"] as const;

export const LINKED_PULL_REQUEST = {
  dismissedAt: null,
  boundBy: { in: [...LINKED_BINDINGS] },
  externalRef: { startsWith: PULL_REQUEST_PREFIX },
} satisfies Prisma.PostResourceWhereInput;

export interface WorkSnapshot {
  readonly state: string | null;
  readonly details: unknown;
}

const pullRequestState = ({ state, details }: WorkSnapshot) => {
  const merged = Option.exists(
    Schema.decodeUnknownOption(ConnectorResourceGithubPullRequestDetailsSchema)(details),
    (pullRequest) => pullRequest.merged === true,
  );

  return merged
    ? Option.some("merged" as const)
    : Schema.decodeUnknownOption(PullRequestStateSchema)(state?.toLowerCase());
};

const linearIssueState = ({ details }: WorkSnapshot) =>
  pipe(
    Schema.decodeUnknownOption(ConnectorResourceLinearIssueDetailsSchema)(details),
    Option.flatMap(({ stateType }) =>
      Schema.decodeUnknownOption(LinearStateTypeSchema)(stateType?.toLowerCase()),
    ),
    Option.map((stateType) => LINEAR_WORK_STATES[stateType]),
  );

export const workStatusEvent = (
  externalRef: string,
  snapshot: WorkSnapshot,
): Option.Option<ConversationStatusEvent> => {
  if (externalRef.startsWith(PULL_REQUEST_PREFIX)) {
    return Option.map(pullRequestState(snapshot), (state) => ({
      _tag: "PullRequest" as const,
      reference: externalRef,
      state,
    }));
  }

  if (externalRef.startsWith(LINEAR_ISSUE_PREFIX)) {
    return Option.map(linearIssueState(snapshot), (state) => ({
      _tag: "Linear" as const,
      reference: externalRef,
      state,
    }));
  }

  return Option.none();
};

export const linkedPullRequests = Effect.fn("circleChat.status.linkedPullRequests")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const bound = yield* db.postResource.findMany({
    where: { ...LINKED_PULL_REQUEST, postId },
    select: { externalRef: true, resource: { select: { state: true, details: true } } },
  });

  return Array.filterMap(bound, ({ externalRef, resource }) =>
    Option.map(pullRequestState(resource), (state) => ({ reference: externalRef, state })),
  );
});

const isWorkStarted = (event: ConversationStatusEvent) =>
  (event._tag === "PullRequest" && event.state === "open") ||
  (event._tag === "Linear" && event.state === "in_progress");

export interface WorkStateChangeOptions {
  readonly externalRef: string;
  readonly previous: Option.Option<WorkSnapshot>;
  readonly next: WorkSnapshot;
}

export const workStateChange = ({ externalRef, previous, next }: WorkStateChangeOptions) => {
  const known = Option.filter(previous, ({ state }) => state !== null);
  const before = Option.map(
    Option.flatMap(known, (snapshot) => workStatusEvent(externalRef, snapshot)),
    statusEventId,
  );

  return Option.filter(
    workStatusEvent(externalRef, next),
    (event) =>
      !Option.contains(before, statusEventId(event)) &&
      (Option.isSome(known) || isWorkStarted(event)),
  );
};

export interface ScheduleWorkStateChangeOptions extends WorkStateChangeOptions {
  readonly organizationId: string;
  readonly atMs: number;
}

export const scheduleWorkStateChange = Effect.fn("circleChat.status.workStateChange")(
  function* ({ organizationId, atMs, ...change }: ScheduleWorkStateChangeOptions) {
    const db = yield* PrismaService;

    const event = workStateChange(change);

    if (Option.isNone(event)) return;

    const bindings = yield* db.postResource.findMany({
      where: {
        organizationId,
        externalRef: change.externalRef,
        dismissedAt: null,
        boundBy: { in: [...LINKED_BINDINGS] },
      },
      select: { postId: true },
    });

    yield* scheduleStatusEventForPosts({
      postIds: Array.map(bindings, ({ postId }) => postId),
      event: event.value,
      atMs,
    });
  },
  logAndIgnoreFailure({ label: "Couldn't schedule conversation statuses for a resource change" }),
);

export interface ScheduleBoundWorkOptions {
  readonly organizationId: string;
  readonly postId: string;
  readonly externalRefs: ReadonlyArray<string>;
}

export const scheduleBoundWorkStarted = Effect.fn("circleChat.status.boundWorkStarted")(
  function* ({ organizationId, postId, externalRefs }: ScheduleBoundWorkOptions) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(externalRefs)) return;

    const atMs = yield* Clock.currentTimeMillis;
    const bound = yield* db.postResource.findMany({
      where: {
        postId,
        externalRef: { in: [...externalRefs] },
        dismissedAt: null,
        boundBy: { in: [...LINKED_BINDINGS] },
      },
      select: { externalRef: true },
    });
    const resources = yield* db.connectorResource.findMany({
      where: {
        organizationId,
        externalRef: { in: Array.map(bound, ({ externalRef }) => externalRef) },
        goneAt: null,
      },
      select: { externalRef: true, state: true, details: true },
    });
    const started = pipe(
      resources,
      Array.filterMap(({ externalRef, ...snapshot }) => workStatusEvent(externalRef, snapshot)),
      Array.filter(isWorkStarted),
    );

    yield* Effect.forEach(
      started,
      (event) => scheduleStatusEventForPosts({ postIds: [postId], event, atMs }),
      { discard: true },
    );
  },
  logAndIgnoreFailure({ label: "Couldn't schedule conversation statuses for bound resources" }),
);
