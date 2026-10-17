import type { BackfillScope, JsonObject, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { AgentConversationStateBackfill } from "./agentConversationState";
import { ENSURE_ROWS_PER_STEP } from "./ensureRowsStep";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const REQUESTED_AT = new Date("2026-01-02T00:00:00.000Z");
const PAUSED_AT = new Date("2026-01-03T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

const seedWorkspaces = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme", createdAt: BEFORE },
      { id: "globex", name: "Globex", createdAt: BEFORE },
    ],
  });
  yield* db.user.createMany({
    data: Array.map(["ada", "gus"], (id) => ({
      id: `user-${id}`,
      name: id,
      email: `${id}@example.test`,
      emailVerified: true,
    })),
  });
  yield* db.member.createMany({
    data: [
      { id: "ada", organizationId: "acme", userId: "user-ada", role: "member", createdAt: BEFORE },
      {
        id: "gus",
        organizationId: "globex",
        userId: "user-gus",
        role: "member",
        createdAt: BEFORE,
      },
    ],
  });
});

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedWorkspaces;
  yield* db.memberAgentConversation.createMany({
    data: [
      {
        id: "acme-idle",
        memberId: "ada",
        organizationId: "acme",
        createdAt: BEFORE,
        updatedAt: BEFORE,
        legacyEventCount: 3,
        legacyMessageCount: 2,
      },
      {
        id: "acme-late",
        memberId: "ada",
        organizationId: "acme",
        createdAt: AFTER,
        updatedAt: AFTER,
      },
      {
        id: "acme-running",
        memberId: "ada",
        organizationId: "acme",
        createdAt: BEFORE,
        updatedAt: BEFORE,
        legacyOngoingStreamId: "stream-legacy",
        legacyGenerationRequestedAt: REQUESTED_AT,
        legacyGenerationRequestedById: "ada",
        legacyHasError: true,
        legacyQueuePausedAt: PAUSED_AT,
        legacyEventCount: 7,
        legacyMessageCount: 5,
        legacyTodoListVersion: "todo-v1",
      },
      {
        id: "globex-idle",
        memberId: "gus",
        organizationId: "globex",
        createdAt: BEFORE,
        updatedAt: BEFORE,
        legacyEventCount: 1,
        legacyMessageCount: 1,
      },
    ],
  });
  yield* db.memberAgentConversation.create({
    data: {
      id: "acme-stated",
      memberId: "ada",
      organizationId: "acme",
      createdAt: BEFORE,
      updatedAt: BEFORE,
      state: { create: { eventCount: 9, messageCount: 8, updatedAt: BEFORE } },
    },
  });
});

const readStates = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversationState.findMany({
    select: {
      id: true,
      ongoingStreamId: true,
      generationRequestedAt: true,
      generationRequestedById: true,
      hasError: true,
      queuePausedAt: true,
      eventCount: true,
      messageCount: true,
      todoListVersion: true,
      updatedAt: true,
    },
    orderBy: { id: "asc" },
  }),
);

const idleState = (id: string, eventCount: number, messageCount: number) => ({
  id,
  ongoingStreamId: null,
  generationRequestedAt: null,
  generationRequestedById: null,
  hasError: false,
  queuePausedAt: null,
  eventCount,
  messageCount,
  todoListVersion: null,
  updatedAt: BEFORE,
});

interface ProcessRequestOptions {
  readonly organizationId: string;
  readonly scope?: BackfillScope;
  readonly checkpoint?: JsonObject | null;
}

const processRequest = ({
  organizationId,
  scope = EVERYWHERE,
  checkpoint = null,
}: ProcessRequestOptions): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "workspace", id: organizationId, workspaceIds: [], attributes: {} },
  checkpoint,
  itemId: createId(),
  runId: createId(),
});

const discover = (scope: BackfillScope) =>
  AgentConversationStateBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: false });

describe("AgentConversationStateBackfill", () => {
  it.effect(
    "discovers workspaces with agent chats from before the cutoff that have no state row",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const globex = yield* discover({ kind: "workspaces", workspaceIds: ["globex"] });

        expect(everywhere).toEqual({
          items: [
            { kind: "workspace", id: "acme", workspaceIds: ["acme"], attributes: { missing: 2 } },
            {
              kind: "workspace",
              id: "globex",
              workspaceIds: ["globex"],
              attributes: { missing: 1 },
            },
          ],
          nextCursor: null,
        });
        expect(globex.items).toEqual([
          { kind: "workspace", id: "globex", workspaceIds: ["globex"], attributes: { missing: 1 } },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "copies each chat's legacy turn state into a state row, idles the chat, and does it once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixture;

        const results = yield* Effect.forEach(["acme", "globex"], (organizationId) =>
          AgentConversationStateBackfill.process(processRequest({ organizationId })),
        );
        const states = yield* readStates;
        const running = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: "acme-running" },
          select: {
            legacyOngoingStreamId: true,
            legacyGenerationRequestedAt: true,
            legacyGenerationRequestedById: true,
            legacyHasError: true,
            legacyQueuePausedAt: true,
            updatedAt: true,
          },
        });

        expect(results).toEqual([
          { status: "succeeded", metrics: { created: 2 } },
          { status: "succeeded", metrics: { created: 1 } },
        ]);
        expect(states).toEqual([
          idleState("acme-idle", 3, 2),
          {
            id: "acme-running",
            ongoingStreamId: "stream-legacy",
            generationRequestedAt: REQUESTED_AT,
            generationRequestedById: "ada",
            hasError: true,
            queuePausedAt: PAUSED_AT,
            eventCount: 7,
            messageCount: 5,
            todoListVersion: "todo-v1",
            updatedAt: BEFORE,
          },
          idleState("acme-stated", 9, 8),
          idleState("globex-idle", 1, 1),
        ]);
        expect(running).toEqual({
          legacyOngoingStreamId: null,
          legacyGenerationRequestedAt: null,
          legacyGenerationRequestedById: null,
          legacyHasError: false,
          legacyQueuePausedAt: null,
          updatedAt: BEFORE,
        });

        const again = yield* discover(EVERYWHERE);
        const rerun = yield* AgentConversationStateBackfill.process(
          processRequest({ organizationId: "acme" }),
        );

        expect(again).toEqual({ items: [], nextCursor: null });
        expect(rerun).toEqual({ status: "skipped", reason: "already_complete" });
        expect(yield* readStates).toEqual(states);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a workspace outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* AgentConversationStateBackfill.process(
          processRequest({
            organizationId: "acme",
            scope: { kind: "workspaces", workspaceIds: ["globex"] },
          }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(Array.map(yield* readStates, ({ id }) => id)).toEqual(["acme-stated"]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "ensures a large workspace in bounded steps and resumes from the checkpoint",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedWorkspaces;
        yield* db.memberAgentConversation.createMany({
          data: Array.makeBy(ENSURE_ROWS_PER_STEP + 1, (n) => ({
            id: `bulk-${String(n).padStart(4, "0")}`,
            memberId: "ada",
            organizationId: "acme",
            createdAt: BEFORE,
            updatedAt: BEFORE,
          })),
        });

        const first = yield* AgentConversationStateBackfill.process(
          processRequest({ organizationId: "acme" }),
        );
        const halfway = yield* db.memberAgentConversationState.count({});
        const second = yield* AgentConversationStateBackfill.process(
          processRequest({
            organizationId: "acme",
            checkpoint: first.status === "pending" ? first.checkpoint : null,
          }),
        );

        expect(first).toEqual({
          status: "pending",
          checkpoint: {
            after: `bulk-${String(ENSURE_ROWS_PER_STEP - 1).padStart(4, "0")}`,
            created: ENSURE_ROWS_PER_STEP,
          },
        });
        expect(halfway).toBe(ENSURE_ROWS_PER_STEP);
        expect(second).toEqual({
          status: "succeeded",
          metrics: { created: ENSURE_ROWS_PER_STEP + 1 },
        });
        expect(yield* db.memberAgentConversationState.count({})).toBe(ENSURE_ROWS_PER_STEP + 1);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
