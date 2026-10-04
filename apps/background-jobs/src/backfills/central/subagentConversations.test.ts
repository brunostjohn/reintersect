import type { BackfillScope, DiscoverBackfillOptions, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { loadAssistantTranscriptRows } from "#ai/transcript/index";
import { SubagentConversationsBackfill } from "./subagentConversations";

const TEST_LAYER = createAllDbsLayer({ seed: true });

const CUTOFF = new Date("2001-01-01T00:00:00.000Z");
const BEFORE = new Date("2000-06-01T00:00:00.000Z");
const FINISHED = new Date("2000-06-01T00:05:00.000Z");
const AFTER = new Date("2001-06-01T00:00:00.000Z");

const READ_CALLED = {
  type: "tool-read",
  toolCallId: "call_read",
  state: "input-available",
  providerExecuted: true,
  input: { file_path: "README.md" },
};

const READ_FINISHED = { ...READ_CALLED, state: "output-available", output: "# Reintersect" };

const CHUNKS = [
  [{ type: "step-start" }, READ_CALLED],
  [READ_FINISHED, { type: "step-start" }, { type: "text", text: "It is a README.", state: "done" }],
];

interface SeedTaskOptions {
  readonly state?: "Running" | "Completed";
  readonly createdAt?: Date;
  readonly chunks?: ReadonlyArray<ReadonlyArray<unknown>>;
}

const seedTask = Effect.fn("test.subagentConversations.seedTask")(function* (
  options: SeedTaskOptions = {},
) {
  const db = yield* PrismaService;

  const createdAt = options.createdAt ?? BEFORE;
  const conversation = yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
    },
    select: { id: true },
  });
  const task = yield* db.memberAgentConversationTask.create({
    data: {
      conversationId: conversation.id,
      toolCallId: createId(),
      kind: "Subagent",
      description: "Read the README",
      state: options.state ?? "Completed",
      startedAt: createdAt,
      finishedAt: options.state === "Running" ? null : FINISHED,
      createdAt,
      partChunks: {
        create: (options.chunks ?? CHUNKS).map((parts, index) => ({
          cursor: index + 1,
          parts: parts as never,
        })),
      },
    },
    select: { id: true },
  });

  return { conversationId: conversation.id, taskId: task.id };
});

const discoverRequest = (scope: BackfillScope = { kind: "all" }): DiscoverBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  cursor: null,
});

const processRequest = (
  id: string,
  scope: BackfillScope = { kind: "all" },
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "task", id, workspaceIds: [REINTERSECT_ORG_ID], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const childOf = Effect.fn("test.subagentConversations.childOf")(function* (taskId: string) {
  const db = yield* PrismaService;

  const task = yield* db.memberAgentConversationTask.findUniqueOrThrow({
    where: { id: taskId },
    select: {
      conversationId: true,
      subagentConversation: {
        select: {
          id: true,
          parentId: true,
          title: true,
          conversationType: true,
          assistantMessages: { select: { id: true, completedAt: true } },
        },
      },
    },
  });
  const child = task.subagentConversation;

  if (child === null) return undefined;

  const [message] = child.assistantMessages;

  if (message === undefined) throw new Error("The child conversation has no reply");

  const stored = yield* loadAssistantTranscriptRows({
    conversationId: child.id,
    messageId: message.id,
  });

  return { task, child, completedAt: message.completedAt, parts: stored.message.parts };
});

describe("SubagentConversationsBackfill", () => {
  it.effect(
    "discovers subagents with stored chunks in scope and skips running ones",
    () =>
      Effect.gen(function* () {
        const settled = yield* seedTask();
        const running = yield* seedTask({ state: "Running" });
        const late = yield* seedTask({ createdAt: AFTER });
        const empty = yield* seedTask({ chunks: [] });

        const page = yield* SubagentConversationsBackfill.discover(discoverRequest());

        const scoped = yield* SubagentConversationsBackfill.discover(
          discoverRequest({ kind: "workspaces", workspaceIds: ["somewhere-else"] }),
        );

        const found = new Map(page.items.map((item) => [item.id, item]));

        expect(found.get(settled.taskId)).toMatchObject({ kind: "task", attributes: {} });
        expect(found.get(running.taskId)).toMatchObject({
          attributes: { skipReason: "still_running" },
        });
        expect(found.has(late.taskId)).toBe(false);
        expect(found.has(empty.taskId)).toBe(false);
        expect(scoped.items).toStrictEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    120_000,
  );

  it.effect(
    "moves a settled subagent's chunks into a sealed child conversation of its chat",
    () =>
      Effect.gen(function* () {
        const { conversationId, taskId } = yield* seedTask();

        const outcome = yield* SubagentConversationsBackfill.process(processRequest(taskId));
        const moved = yield* childOf(taskId);

        expect(outcome).toMatchObject({ status: "succeeded" });
        expect(moved?.child).toMatchObject({
          parentId: conversationId,
          title: "Read the README",
          conversationType: "claudeCode",
        });
        expect(moved?.completedAt).toStrictEqual(FINISHED);
        expect(moved?.parts).toStrictEqual([
          { type: "step-start" },
          READ_FINISHED,
          { type: "step-start" },
          { type: "text", text: "It is a README.", state: "done" },
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    120_000,
  );

  it.effect(
    "leaves converted, running and out-of-scope subagents alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const converted = yield* seedTask();
        const running = yield* seedTask({ state: "Running" });
        const elsewhere = yield* seedTask();

        yield* SubagentConversationsBackfill.process(processRequest(converted.taskId));

        const rerun = yield* SubagentConversationsBackfill.process(
          processRequest(converted.taskId),
        );
        const stillRunning = yield* SubagentConversationsBackfill.process(
          processRequest(running.taskId),
        );
        const outOfScope = yield* SubagentConversationsBackfill.process(
          processRequest(elsewhere.taskId, { kind: "workspaces", workspaceIds: ["elsewhere"] }),
        );
        const children = yield* db.memberAgentConversation.count({
          where: { parentId: { in: [converted.conversationId, running.conversationId] } },
        });

        expect(rerun).toStrictEqual({ status: "skipped", reason: "already_converted" });
        expect(stillRunning).toStrictEqual({ status: "skipped", reason: "still_running" });
        expect(outOfScope).toStrictEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(children).toBe(1);
        expect(yield* childOf(elsewhere.taskId)).toBeUndefined();
      }).pipe(Effect.provide(TEST_LAYER)),
    120_000,
  );
});
