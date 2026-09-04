import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { clearCompletedTodos, promoteNextPending, type TodoList } from "./todoState";

const todo = (id: string, status: "pending" | "in_progress" | "completed") => ({
  id,
  title: `Todo ${id}`,
  status,
});

const prismaFixture = (todos: TodoList | null) => {
  const writes: Array<Record<string, unknown>> = [];
  const layer = Layer.succeed(PrismaService, {
    memberAgentConversation: {
      findUnique: () => Effect.succeed({ todos }),
      update: (args: Record<string, unknown>) => {
        writes.push(args);

        return Effect.succeed({});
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
        { where: { id: "conversation-1" }, data: { todos: [] } },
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
