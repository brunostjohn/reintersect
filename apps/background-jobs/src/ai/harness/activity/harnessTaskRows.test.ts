import type { HarnessTaskKind } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { findHarnessAgentTask, linkHarnessAgent, reviveHarnessTask } from "./harnessAgentRows";
import {
  appendHarnessTaskOutput,
  endHarnessTask,
  markHarnessTasksLost,
  settleRunningHarnessTasks,
  summarizeHarnessTask,
  upsertHarnessTask,
  writeHarnessTaskActivity,
} from "./harnessTaskRows";

const TEST_LAYER = createAllDbsLayer({ seed: true });

const seedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
    },
    select: { id: true },
  });
});

const task = (conversationId: string, toolCallId: string, kind: HarnessTaskKind) =>
  upsertHarnessTask({
    conversationId,
    assistantMessageId: "assistant-1",
    toolCallId,
    kind,
    description: "Survey the repository",
    harnessAgentId: Option.none(),
  });

describe("harness task rows", () => {
  it.effect.each(["Subagent", "Command"] as const)(
    "keeps one %s row per tool call and stores its output",
    (kind) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { id: conversationId } = yield* seedConversation;
        const rowId = yield* task(conversationId, "toolu_a", kind);
        const again = yield* task(conversationId, "toolu_a", kind);

        yield* appendHarnessTaskOutput({
          rowId,
          chunks: [
            { cursor: 1, content: "tick 1\n" },
            { cursor: 2, content: "tick 2\n" },
          ],
        });
        yield* writeHarnessTaskActivity({ rowId, activity: "Reading the README" });
        yield* endHarnessTask({
          rowId,
          state: "Completed",
          finishedAt: new Date("2026-09-30T16:50:28.603Z"),
          summary: Option.some("Three entries."),
          activity: Option.some("Writing the summary"),
        });
        yield* summarizeHarnessTask({ rowId, summary: "Three entries, one visible." });

        const row = yield* db.memberAgentConversationTask.findUniqueOrThrow({
          where: { id: rowId },
          include: { outputChunks: { orderBy: { cursor: "asc" } } },
        });

        expect(again).toBe(rowId);
        expect(row).toMatchObject({
          conversationId,
          toolCallId: "toolu_a",
          assistantMessageId: "assistant-1",
          kind,
          commandId: null,
          state: "Completed",
          activity: "Writing the summary",
          summary: "Three entries, one visible.",
          finishedAt: new Date("2026-09-30T16:50:28.603Z"),
          continuationState: "Disabled",
        });
        expect(row.outputChunks.map(({ stream, content }) => [stream, content])).toStrictEqual([
          ["Stdout", "tick 1\n"],
          ["Stdout", "tick 2\n"],
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("settles only this conversation's running harness tasks", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { id: conversationId } = yield* seedConversation;
      const { id: otherConversationId } = yield* seedConversation;
      const running = yield* task(conversationId, "toolu_a", "Subagent");
      const shell = yield* task(conversationId, "toolu_b", "BackgroundCommand");
      const monitor = yield* task(conversationId, "toolu_d", "Monitor");
      const finished = yield* task(conversationId, "toolu_c", "Subagent");
      const elsewhere = yield* task(otherConversationId, "toolu_a", "Subagent");
      const command = yield* db.memberAgentConversationTask.create({
        data: {
          conversationId,
          kind: "Command",
          description: "pnpm build",
          startedAt: new Date(),
        },
      });

      yield* endHarnessTask({
        rowId: finished,
        state: "Completed",
        finishedAt: new Date(),
        summary: Option.none(),
        activity: Option.none(),
      });
      yield* settleRunningHarnessTasks({ conversationId, state: "Cancelled" });
      yield* markHarnessTasksLost(otherConversationId);

      const states = yield* db.memberAgentConversationTask.findMany({
        where: { id: { in: [running, shell, monitor, finished, elsewhere, command.id] } },
        select: { id: true, state: true, finishedAt: true },
      });
      const stateOf = (id: string) => states.find((row) => row.id === id);

      expect(stateOf(running)).toMatchObject({ state: "Cancelled", finishedAt: expect.any(Date) });
      expect(stateOf(shell)).toMatchObject({ state: "Cancelled" });
      expect(stateOf(monitor)).toMatchObject({ state: "Cancelled" });
      expect(stateOf(finished)).toMatchObject({ state: "Completed" });
      expect(stateOf(elsewhere)).toMatchObject({ state: "Lost" });
      expect(stateOf(command.id)).toMatchObject({
        state: "Cancelled",
        finishedAt: expect.any(Date),
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("finds a subagent by its harness agent id and runs it again when resumed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { id: conversationId } = yield* seedConversation;
      const { id: otherConversationId } = yield* seedConversation;
      const spawned = yield* upsertHarnessTask({
        conversationId,
        assistantMessageId: "assistant-1",
        toolCallId: "toolu_a",
        kind: "Subagent",
        description: "Survey the repository",
        harnessAgentId: Option.some("agent-a"),
      });
      const unlinked = yield* task(conversationId, "toolu_b", "Subagent");

      yield* endHarnessTask({
        rowId: spawned,
        state: "Completed",
        finishedAt: new Date("2026-09-30T16:50:28.603Z"),
        summary: Option.none(),
        activity: Option.none(),
      });
      yield* linkHarnessAgent({ rowId: unlinked, harnessAgentId: "agent-b" });
      yield* linkHarnessAgent({ rowId: unlinked, harnessAgentId: "agent-c" });

      const found = yield* findHarnessAgentTask({ conversationId, harnessAgentId: "agent-a" });
      const linked = yield* findHarnessAgentTask({ conversationId, harnessAgentId: "agent-b" });
      const elsewhere = yield* findHarnessAgentTask({
        conversationId: otherConversationId,
        harnessAgentId: "agent-a",
      });

      yield* reviveHarnessTask(spawned);

      const revived = yield* db.memberAgentConversationTask.findUniqueOrThrow({
        where: { id: spawned },
        select: { state: true, finishedAt: true, harnessAgentId: true },
      });

      expect(found).toStrictEqual(
        Option.some({
          id: spawned,
          state: "Completed",
          finishedAt: new Date("2026-09-30T16:50:28.603Z"),
        }),
      );
      expect(Option.map(linked, ({ id }) => id)).toStrictEqual(Option.some(unlinked));
      expect(elsewhere).toStrictEqual(Option.none());
      expect(revived).toStrictEqual({
        state: "Running",
        finishedAt: null,
        harnessAgentId: "agent-a",
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );
});
