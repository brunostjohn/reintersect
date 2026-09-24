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
import { aiQueries } from "#queries/ai";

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
