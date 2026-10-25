import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import {
  conversationTurnState,
  conversationTurnStateSelect,
} from "@reintersect/database/turnState";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { writeHarnessTodos } from "./harnessSideChannels";
import { seedHarnessConversation } from "./harnessTestFixtures";

const CONVERSATION_ID = "harness-side-channel-conversation";
const USER = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const seed = seedHarnessConversation({
  conversationId: CONVERSATION_ID,
  conversationType: "claudeCode",
  modelProvider: ModelProvider.AnthropicClaudeCode,
  modelId: "claude-opus-5-5",
});

const storedTodos = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
    where: { id: CONVERSATION_ID },
    select: conversationTurnStateSelect,
  });

  return conversationTurnState(conversation).todos;
});

describe("writeHarnessTodos", () => {
  it.live("stores the harness's todo list with ids that stay stable across updates", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* seed;

      const write = writeHarnessTodos({
        conversationId: CONVERSATION_ID,
        user: USER,
        todoSemaphore: yield* Effect.makeSemaphore(1),
      });

      yield* write({
        todos: [
          { content: "Read the failing test", status: "in_progress", activeForm: "Reading" },
          { content: "Fix the parser", status: "pending", activeForm: "Fixing" },
          { content: "Fix the parser", status: "pending", activeForm: "Fixing" },
        ],
      });

      const planned = yield* storedTodos;

      yield* write(
        JSON.stringify({
          todos: [
            { content: "Read the failing test", status: "completed" },
            { content: "Fix the parser", status: "completed" },
            { content: "Fix the parser", status: "completed" },
          ],
        }),
      );

      const finished = yield* storedTodos;
      const events = yield* posthog.getCapturedEvents;

      expect(planned).toStrictEqual([
        { id: expect.any(String), title: "Read the failing test", status: "in_progress" },
        { id: expect.any(String), title: "Fix the parser", status: "pending" },
        { id: expect.any(String), title: "Fix the parser", status: "pending" },
      ]);
      expect(new Set(planned?.map(({ id }) => id)).size).toBe(3);
      expect(finished?.map(({ id }) => id)).toStrictEqual(planned?.map(({ id }) => id));
      expect(finished?.every(({ status }) => status === "completed")).toBe(true);
      expect(events.map(({ event }) => event)).toContain("agent_todo_list_completed");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.live("stores a Codex plan as the todo list, one todo per step with its status", () =>
    Effect.gen(function* () {
      yield* seed;

      const write = writeHarnessTodos({
        conversationId: CONVERSATION_ID,
        user: USER,
        todoSemaphore: yield* Effect.makeSemaphore(1),
      });

      yield* write({
        explanation: "Reading before changing anything.",
        plan: [
          { step: "Read the failing test", status: "completed" },
          { step: "Fix the parser", status: "in_progress" },
          { step: "Run the suite", status: "pending" },
        ],
      });

      const planned = yield* storedTodos;

      yield* write(
        JSON.stringify({
          plan: [
            { step: "Read the failing test", status: "completed" },
            { step: "Fix the parser", status: "completed" },
            { step: "Run the suite", status: "completed" },
          ],
        }),
      );

      const finished = yield* storedTodos;

      expect(planned).toStrictEqual([
        { id: expect.any(String), title: "Read the failing test", status: "completed" },
        { id: expect.any(String), title: "Fix the parser", status: "in_progress" },
        { id: expect.any(String), title: "Run the suite", status: "pending" },
      ]);
      expect(finished?.map(({ id }) => id)).toStrictEqual(planned?.map(({ id }) => id));
      expect(finished?.every(({ status }) => status === "completed")).toBe(true);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.live("rejects a todo call it cannot read without touching the list", () =>
    Effect.gen(function* () {
      yield* seed;

      const write = writeHarnessTodos({
        conversationId: CONVERSATION_ID,
        user: USER,
        todoSemaphore: yield* Effect.makeSemaphore(1),
      });

      const unreadable = yield* write({ todos: "not a list" }).pipe(Effect.exit);
      const unknownStatus = yield* write({ plan: [{ step: "Fix it", status: "inProgress" }] }).pipe(
        Effect.exit,
      );

      expect(unreadable._tag).toBe("Failure");
      expect(unknownStatus._tag).toBe("Failure");
      expect(yield* storedTodos).toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
