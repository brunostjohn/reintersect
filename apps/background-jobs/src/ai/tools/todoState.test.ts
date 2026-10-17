import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import {
  captureCompletedTodos,
  clearCompletedTodos,
  promoteNextPending,
  type TodoList,
  writeTodos,
} from "./todoState";

const todo = (id: string, status: "pending" | "in_progress" | "completed") => ({
  id,
  title: `Todo ${id}`,
  status,
});

const prismaFixture = (todos: TodoList | null) => {
  const writes: Array<Record<string, unknown>> = [];
  const layer = Layer.succeed(PrismaService, {
    $queryRaw: () => Effect.succeed([{ created: 0 }]),
    memberAgentConversation: {
      findUnique: () =>
        Effect.succeed({ state: { todos, todoListVersion: null, todoListCompletedAt: null } }),
    },
    memberAgentConversationState: {
      updateMany: (args: Record<string, unknown>) => {
        writes.push(args);

        return Effect.succeed({ count: 1 });
      },
    },
  } as unknown as PrismaService);

  return { writes, layer };
};

describe("promoteNextPending", () => {
  it("promotes the first pending item when nothing is in progress", () => {
    const promoted = promoteNextPending([
      todo("a", "completed"),
      todo("b", "pending"),
      todo("c", "pending"),
    ]);

    expect(promoted.map(({ status }) => status)).toStrictEqual([
      "completed",
      "in_progress",
      "pending",
    ]);
  });

  it("leaves the list alone while an item is in progress", () => {
    const todos: TodoList = [todo("a", "in_progress"), todo("b", "pending")];

    expect(promoteNextPending(todos)).toStrictEqual(todos);
  });

  it("leaves a fully completed list alone", () => {
    const todos: TodoList = [todo("a", "completed"), todo("b", "completed")];

    expect(promoteNextPending(todos)).toStrictEqual(todos);
  });
});

describe("clearCompletedTodos", () => {
  it.effect("erases a fully completed list", () => {
    const fixture = prismaFixture([todo("a", "completed"), todo("b", "completed")]);

    return Effect.gen(function* () {
      yield* clearCompletedTodos("conversation-1");

      expect(fixture.writes).toStrictEqual([
        {
          where: { id: "conversation-1" },
          data: { todos: [], todoListVersion: expect.any(String), todoListCompletedAt: null },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves unfinished lists alone", () => {
    const fixture = prismaFixture([todo("a", "completed"), todo("b", "pending")]);

    return Effect.gen(function* () {
      yield* clearCompletedTodos("conversation-1");

      expect(fixture.writes).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("no-ops on an absent or empty list", () => {
    const fixture = prismaFixture(null);

    return Effect.gen(function* () {
      yield* clearCompletedTodos("conversation-1");

      expect(fixture.writes).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });
});

describe("completed todo analytics", () => {
  it.effect(
    "claims each persisted list version once across completion, reordering and text edits",
    () => {
      const rows = new Map<
        string,
        { todos: TodoList; todoListVersion: string | null; todoListCompletedAt: Date | null }
      >([["conversation", { todos: [], todoListVersion: null, todoListCompletedAt: null }]]);
      const captures: Array<{ properties: Record<string, unknown>; options: { timestamp: Date } }> =
        [];
      const layer = Layer.mergeAll(
        Layer.succeed(CurrentUser, { memberId: "member", orgId: "workspace", userId: "user" }),
        Layer.succeed(PrismaService, {
          $queryRaw: () => Effect.succeed([{ created: 0 }]),
          memberAgentConversation: {
            findUnique: () => Effect.sync(() => ({ state: rows.get("conversation") })),
          },
          memberAgentConversationState: {
            updateMany: ({
              where,
              data,
            }: {
              where: { todoListVersion?: string };
              data: Record<string, unknown>;
            }) =>
              Effect.sync(() => {
                const row = rows.get("conversation");
                if (!row) throw new Error("Fixture row missing");
                if (
                  where.todoListVersion !== undefined &&
                  (row.todoListCompletedAt || row.todoListVersion !== where.todoListVersion)
                )
                  return { count: 0 };
                Object.assign(row, data);
                return { count: 1 };
              }),
          },
        } as unknown as PrismaService),
        Layer.succeed(AnalyticsService, {
          forSubject: () => ({
            capture: (
              _event: string,
              properties: Record<string, unknown>,
              options: { timestamp: Date },
            ) => Effect.sync(() => captures.push({ properties, options })),
          }),
        } as unknown as AnalyticsService),
      );

      return Effect.gen(function* () {
        yield* writeTodos("conversation", [todo("a", "pending"), todo("b", "pending")]);
        yield* captureCompletedTodos("conversation", [todo("a", "pending")]);
        expect(captures).toHaveLength(0);

        const completed = [todo("a", "completed"), todo("b", "completed")];
        yield* writeTodos("conversation", completed);
        yield* captureCompletedTodos("conversation", completed);
        const timestamp = rows.get("conversation")?.todoListCompletedAt;
        yield* writeTodos("conversation", [
          todo("b", "completed"),
          { ...todo("a", "completed"), title: "Edited" },
        ]);
        yield* captureCompletedTodos("conversation", completed);
        yield* writeTodos("conversation", [todo("a", "pending"), todo("b", "completed")]);
        yield* writeTodos("conversation", completed);
        yield* captureCompletedTodos("conversation", completed);
        expect(captures).toHaveLength(1);
        expect(captures[0]?.options.timestamp).toEqual(timestamp);

        yield* writeTodos("conversation", [todo("c", "completed")]);
        yield* captureCompletedTodos("conversation", [todo("c", "completed")]);
        expect(captures).toHaveLength(2);
        expect(captures[0]?.properties.$insert_id).not.toEqual(captures[1]?.properties.$insert_id);
      }).pipe(Effect.provide(layer));
    },
  );
});
