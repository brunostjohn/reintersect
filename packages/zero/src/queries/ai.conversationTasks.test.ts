import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import {
  aiQueries,
  CONVERSATION_RUNNING_TASKS_LIMIT,
  CONVERSATION_TASKS_QUERY_LIMIT,
} from "#queries/ai";

interface SeedTaskOptions {
  conversationId: string;
  kind?: "Command" | "RepositorySetup";
  startedAt: Date;
  finishedAt?: Date;
  state?: "Running" | "Completed" | "Failed" | "Cancelled" | "Lost";
  summary?: string;
}

const seedTask = Effect.fn("test.seedTask")(function* ({
  conversationId,
  kind,
  startedAt,
  finishedAt,
  state,
  summary,
}: SeedTaskOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversationTask.create({
    data: {
      id,
      conversationId,
      kind: kind ?? "RepositorySetup",
      description: "Set up reintersect/reintersect",
      state: state ?? "Running",
      summary,
      startedAt,
      finishedAt,
    },
  });

  return id;
});

interface SeedConversationWithTasksOptions {
  memberId: string;
  deletedAt?: Date;
}

const seedConversationWithTasks = Effect.fn("test.seedConversationWithTasks")(function* (
  options: SeedConversationWithTasksOptions,
) {
  const conversationId = yield* seedConversation({ ...options, lastMessageAt: at(0) });
  const setup = yield* seedTask({
    conversationId,
    startedAt: at(1),
    summary:
      '{"kind":"repositorySetupProgress","version":1,"durationMilliseconds":1200,"steps":[]}',
  });
  const command = yield* seedTask({
    conversationId,
    kind: "Command",
    startedAt: at(4),
    finishedAt: at(5),
    state: "Completed",
    summary: "Command exited with code 0.",
  });

  return { command, conversationId, setup };
});

describe("ai.conversationTasks", () => {
  it.effect(
    "returns the owner's tasks newest first with their live summary and timestamps",
    () =>
      Effect.gen(function* () {
        const { command, conversationId, setup } = yield* seedConversationWithTasks({
          memberId: BRUNO_MEMBER_ID,
        });

        const rows = yield* runZQL(
          aiQueries.conversationTasks.fn({ args: { conversationId }, ctx: brunoContext }),
        );

        expect(rows.map(({ id }) => id)).toStrictEqual([command, setup]);
        expect(rows.map(({ kind }) => kind)).toStrictEqual(["Command", "RepositorySetup"]);
        expect(rows.map(({ state }) => state)).toStrictEqual(["Completed", "Running"]);
        expect(rows[1]?.summary).toContain("repositorySetupProgress");
        expect(rows[0]?.startedAt).toBe(at(4).getTime());
        expect(rows[0]?.finishedAt).toBe(at(5).getTime());
        expect(rows[1]?.finishedAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes the tasks of another conversation",
    () =>
      Effect.gen(function* () {
        const { conversationId } = yield* seedConversationWithTasks({ memberId: BRUNO_MEMBER_ID });
        const other = yield* seedConversationWithTasks({ memberId: BRUNO_MEMBER_ID });

        const rows = yield* runZQL(
          aiQueries.conversationTasks.fn({ args: { conversationId }, ctx: brunoContext }),
        );

        expect(rows.map(({ id }) => id)).not.toContain(other.setup);
        expect(rows.map(({ id }) => id)).not.toContain(other.command);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing to a member the conversation was never shared with",
    () =>
      Effect.gen(function* () {
        const { conversationId } = yield* seedConversationWithTasks({ memberId: BRUNO_MEMBER_ID });

        const rows = yield* runZQL(
          aiQueries.conversationTasks.fn({ args: { conversationId }, ctx: fabiaContext }),
        );

        expect(rows).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns the tasks once the conversation is shared with that member",
    () =>
      Effect.gen(function* () {
        const { command, conversationId, setup } = yield* seedConversationWithTasks({
          memberId: BRUNO_MEMBER_ID,
        });

        yield* grantMemberShare({
          conversationId,
          memberId: FABIA_MEMBER_ID,
          permission: "read",
        });

        const rows = yield* runZQL(
          aiQueries.conversationTasks.fn({ args: { conversationId }, ctx: fabiaContext }),
        );

        expect(rows.map(({ id }) => id)).toStrictEqual([command, setup]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides the tasks of a soft-deleted conversation from its owner",
    () =>
      Effect.gen(function* () {
        const { conversationId } = yield* seedConversationWithTasks({
          memberId: BRUNO_MEMBER_ID,
          deletedAt: at(5),
        });

        const rows = yield* runZQL(
          aiQueries.conversationTasks.fn({ args: { conversationId }, ctx: brunoContext }),
        );

        expect(rows).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.conversationTask", () => {
  it.effect(
    "returns one task by id, even one older than the recent window",
    () =>
      Effect.gen(function* () {
        const { conversationId, setup } = yield* seedConversationWithTasks({
          memberId: BRUNO_MEMBER_ID,
        });

        yield* Effect.forEach(
          Array.from({ length: CONVERSATION_TASKS_QUERY_LIMIT }, (_, index) => index),
          (index) =>
            seedTask({
              conversationId,
              kind: "Command",
              startedAt: at(10 + index),
              finishedAt: at(11 + index),
              state: "Completed",
            }),
          { discard: true },
        );

        const task = yield* runZQL(
          aiQueries.conversationTask.fn({
            args: { conversationId, taskId: setup },
            ctx: brunoContext,
          }),
        );

        expect(task?.id).toBe(setup);
        expect(task?.state).toBe("Running");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing for another conversation's task or a member it was never shared with",
    () =>
      Effect.gen(function* () {
        const { conversationId, setup } = yield* seedConversationWithTasks({
          memberId: BRUNO_MEMBER_ID,
        });
        const other = yield* seedConversationWithTasks({ memberId: BRUNO_MEMBER_ID });

        const crossed = yield* runZQL(
          aiQueries.conversationTask.fn({
            args: { conversationId, taskId: other.setup },
            ctx: brunoContext,
          }),
        );
        const unshared = yield* runZQL(
          aiQueries.conversationTask.fn({
            args: { conversationId, taskId: setup },
            ctx: fabiaContext,
          }),
        );

        yield* grantMemberShare({
          conversationId,
          memberId: FABIA_MEMBER_ID,
          permission: "read",
        });

        const shared = yield* runZQL(
          aiQueries.conversationTask.fn({
            args: { conversationId, taskId: setup },
            ctx: fabiaContext,
          }),
        );

        expect(crossed).toBeUndefined();
        expect(unshared).toBeUndefined();
        expect(shared?.id).toBe(setup);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.conversationRunningTasks", () => {
  it.effect(
    "returns only the running tasks, even one older than the recent window",
    () =>
      Effect.gen(function* () {
        const { conversationId, setup } = yield* seedConversationWithTasks({
          memberId: BRUNO_MEMBER_ID,
        });

        yield* Effect.forEach(
          Array.from({ length: CONVERSATION_TASKS_QUERY_LIMIT }, (_, index) => index),
          (index) =>
            seedTask({
              conversationId,
              kind: "Command",
              startedAt: at(10 + index),
              finishedAt: at(11 + index),
              state: "Completed",
            }),
          { discard: true },
        );

        const recent = yield* runZQL(
          aiQueries.conversationTasks.fn({ args: { conversationId }, ctx: brunoContext }),
        );
        const running = yield* runZQL(
          aiQueries.conversationRunningTasks.fn({ args: { conversationId }, ctx: brunoContext }),
        );

        expect(recent.map(({ id }) => id)).not.toContain(setup);
        expect(running.map(({ id }) => id)).toStrictEqual([setup]);
        expect(running[0]?.state).toBe("Running");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "caps the running tasks at the newest ones within the limit",
    () =>
      Effect.gen(function* () {
        const { conversationId, setup } = yield* seedConversationWithTasks({
          memberId: BRUNO_MEMBER_ID,
        });
        const newer = yield* Effect.forEach(
          Array.from({ length: CONVERSATION_RUNNING_TASKS_LIMIT }, (_, index) => index),
          (index) => seedTask({ conversationId, kind: "Command", startedAt: at(100 - index) }),
        );

        const running = yield* runZQL(
          aiQueries.conversationRunningTasks.fn({ args: { conversationId }, ctx: brunoContext }),
        );

        expect(running.map(({ id }) => id)).toStrictEqual(newer);
        expect(running.map(({ id }) => id)).not.toContain(setup);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes the running tasks of another conversation",
    () =>
      Effect.gen(function* () {
        const { conversationId } = yield* seedConversationWithTasks({ memberId: BRUNO_MEMBER_ID });
        const other = yield* seedConversationWithTasks({ memberId: BRUNO_MEMBER_ID });

        const rows = yield* runZQL(
          aiQueries.conversationRunningTasks.fn({ args: { conversationId }, ctx: brunoContext }),
        );

        expect(rows.map(({ id }) => id)).not.toContain(other.setup);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing to a member until the conversation is shared with them",
    () =>
      Effect.gen(function* () {
        const { conversationId, setup } = yield* seedConversationWithTasks({
          memberId: BRUNO_MEMBER_ID,
        });

        const hidden = yield* runZQL(
          aiQueries.conversationRunningTasks.fn({ args: { conversationId }, ctx: fabiaContext }),
        );

        yield* grantMemberShare({
          conversationId,
          memberId: FABIA_MEMBER_ID,
          permission: "read",
        });

        const shared = yield* runZQL(
          aiQueries.conversationRunningTasks.fn({ args: { conversationId }, ctx: fabiaContext }),
        );

        expect(hidden).toStrictEqual([]);
        expect(shared.map(({ id }) => id)).toStrictEqual([setup]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides the running tasks of a soft-deleted conversation from its owner",
    () =>
      Effect.gen(function* () {
        const { conversationId } = yield* seedConversationWithTasks({
          memberId: BRUNO_MEMBER_ID,
          deletedAt: at(5),
        });

        const rows = yield* runZQL(
          aiQueries.conversationRunningTasks.fn({ args: { conversationId }, ctx: brunoContext }),
        );

        expect(rows).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
