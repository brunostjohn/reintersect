import type { MemoryExtractionOutcome } from "#memory/conversationExtraction";
import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  AiObservabilityDisabled,
  AnalyticsService,
  PosthogService,
  RedisClientService,
  WebPages,
} from "@reintersect/effect/services";
import { UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { Effect, FiberRef, Layer, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { MemoryFollowupsBestEffort } from "#memory/followups";
import { MemoryScheduling } from "#memory/scheduling";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";
import { AgentMemoryBackfill } from "./memory";

const fakes = vi.hoisted(() => ({
  decisionFindMany: vi.fn(),
  conversationFindMany: vi.fn(),
  postFindMany: vi.fn(),
  decisionFindFirst: vi.fn(),
  conversationFindFirst: vi.fn(),
  postFindFirst: vi.fn(),
  conversation: vi.fn(),
  post: vi.fn(),
  mirror: vi.fn(),
}));

vi.mock("#memory/conversationExtraction", () => ({
  extractConversationMemoriesOnce: fakes.conversation,
}));
vi.mock("#memory/postExtraction", () => ({ extractPostMemoriesOnce: fakes.post }));
vi.mock("#memory/decisionMirror", () => ({ mirrorDecisionMemory: fakes.mirror }));
vi.mock("#memory/flag", async () => {
  const { Effect: E, FiberRef: F } = await import("effect");
  const override = F.unsafeMake(false);

  return {
    MemoryFeatureGateOverride: override,
    memoryEnabled: () => E.map(F.get(override), Boolean),
  };
});

const CUTOFF = new Date("2026-09-27T12:00:00.000Z");
const ZERO_COUNTERS = {
  added: 0,
  blockedByForget: 0,
  droppedInvalid: 0,
  droppedSecret: 0,
  skippedDuplicate: 0,
  superseded: 0,
};
const database = Layer.mergeAll(
  Layer.succeed(AgentMemory, {} as never),
  Layer.succeed(AnalyticsService, {} as never),
  Layer.succeed(RedisClientService, {} as never),
  Layer.succeed(PosthogService, {} as never),
  Layer.succeed(WebPages, {} as never),
  Layer.succeed(MemoryScheduling, {} as never),
  Layer.succeed(CodingEnvironmentVariables, {} as never),
  Layer.succeed(GithubCoding, {} as never),
  Layer.succeed(SearchSyncScheduler, {} as never),
  Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  AiObservabilityDisabled,
  MemoryRepositoryAccessAllowAll,
  TypeSafeUnconfiguredTestLayer,
  UserModelCredentialsTestLayer,
  Layer.succeed(PrismaService, {
    teamMessageBoardPostDecision: {
      findMany: fakes.decisionFindMany,
      findFirst: fakes.decisionFindFirst,
    },
    memberAgentConversation: {
      findMany: fakes.conversationFindMany,
      findFirst: fakes.conversationFindFirst,
    },
    teamMessageBoardPost: { findMany: fakes.postFindMany, findFirst: fakes.postFindFirst },
  } as never),
);
const processRequest = (kind: string): ProcessBackfillOptions => ({
  scope: { kind: "all" },
  cutoff: CUTOFF,
  parameters: {},
  target: { kind, id: "source-1", workspaceIds: ["workspace-1"], attributes: {} },
  checkpoint: null,
  itemId: "item-1",
  runId: "run-1",
});

beforeEach(() => {
  vi.clearAllMocks();
  fakes.decisionFindMany.mockReturnValue(Effect.succeed([]));
  fakes.conversationFindMany.mockReturnValue(Effect.succeed([]));
  fakes.postFindMany.mockReturnValue(Effect.succeed([]));
  fakes.conversationFindFirst.mockReturnValue(Effect.succeed({ id: "source-1" }));
  fakes.postFindFirst.mockReturnValue(Effect.succeed({ id: "source-1" }));
  fakes.decisionFindFirst.mockReturnValue(Effect.succeed({ postId: "post-1" }));
  fakes.conversation.mockReturnValue(
    Effect.succeed({ counters: ZERO_COUNTERS, eventsRemain: false }),
  );
  fakes.post.mockReturnValue(Effect.succeed({ counters: ZERO_COUNTERS, eventsRemain: false }));
  fakes.mirror.mockReturnValue(Effect.succeed({ status: "succeeded", metrics: { added: 1 } }));
});

describe("AgentMemoryBackfill", () => {
  it("publishes form descriptions and conservative defaults", () => {
    expect(AgentMemoryBackfill.metadata.parameterSchema).toMatchObject({
      properties: {
        includePosts: { type: "boolean", default: false, description: expect.any(String) },
        overrideFeatureGates: { type: "boolean", default: false, description: expect.any(String) },
      },
    });
  });
  it.effect("bounds discovery and propagates each requested scope to every source kind", () =>
    Effect.gen(function* () {
      const scopes: ReadonlyArray<BackfillScope> = [
        { kind: "all" },
        { kind: "workspaces", workspaceIds: ["one"] },
        { kind: "workspaces", workspaceIds: ["one", "two"] },
      ];

      yield* Effect.forEach(scopes, (scope) =>
        Effect.gen(function* () {
          yield* Effect.forEach([0, 1, 2], (phase) =>
            AgentMemoryBackfill.discover({
              scope,
              cutoff: CUTOFF,
              cursor: { phase, after: "previous" },
              parameters: { includePosts: true },
            }),
          );

          const organizationId = scope.kind === "all" ? undefined : { in: scope.workspaceIds };
          const common = { createdAt: { lte: CUTOFF }, id: { gt: "previous" } };

          expect(fakes.decisionFindMany).toHaveBeenLastCalledWith(
            expect.objectContaining({
              where: expect.objectContaining({
                ...common,
                post: { team: { orgId: organizationId } },
              }),
            }),
          );
          expect(fakes.conversationFindMany).toHaveBeenLastCalledWith(
            expect.objectContaining({
              where: expect.objectContaining({
                ...common,
                organizationId,
                deletedAt: null,
                OR: [
                  { state: { is: { messageCount: { gt: 1 } } } },
                  { state: { is: null }, legacyMessageCount: { gt: 1 } },
                ],
              }),
            }),
          );
          expect(fakes.conversationFindMany.mock.lastCall?.[0].where).not.toHaveProperty(
            "messageCount",
          );
          expect(fakes.postFindMany).toHaveBeenLastCalledWith(
            expect.objectContaining({
              where: expect.objectContaining({ ...common, team: { orgId: organizationId } }),
            }),
          );
        }),
      );

      expect(fakes.conversation).not.toHaveBeenCalled();
      expect(fakes.post).not.toHaveBeenCalled();
      expect(fakes.mirror).not.toHaveBeenCalled();
    }).pipe(Effect.provide(database)),
  );

  it.effect("defaults to decisions and conversations and reports preview gate skips", () =>
    Effect.gen(function* () {
      fakes.conversationFindMany.mockReturnValue(
        Effect.succeed([
          {
            id: "conversation",
            organizationId: "workspace",
            member: { userId: "user", deactivated: false },
          },
        ]),
      );
      const page = yield* AgentMemoryBackfill.discover({
        scope: { kind: "all" },
        cutoff: CUTOFF,
        parameters: {},
        cursor: { phase: 1, after: null },
      });

      expect(page.nextCursor).toBeNull();
      expect(page.items[0]?.attributes.skipReason).toBe("feature_disabled");
      expect(fakes.postFindMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(database)),
  );

  it.effect("inherits the run override inside extraction and restores it afterward", () =>
    Effect.gen(function* () {
      fakes.conversation.mockImplementation(() =>
        Effect.map(
          Effect.all([
            FiberRef.get(MemoryFeatureGateOverride),
            FiberRef.get(MemoryFollowupsBestEffort),
          ]),
          ([enabled, followups]) => {
            expect(enabled).toBe(true);
            expect(followups).toBe(true);

            return { counters: ZERO_COUNTERS, eventsRemain: false };
          },
        ),
      );

      const result = yield* AgentMemoryBackfill.process({
        ...processRequest("conversation"),
        parameters: { overrideFeatureGates: true },
      });

      expect(result.status).toBe("succeeded");
      expect(yield* FiberRef.get(MemoryFeatureGateOverride)).toBe(false);
      expect(fakes.conversation).toHaveBeenCalledWith(expect.objectContaining({ cutoff: CUTOFF }));
    }).pipe(Effect.provide(database)),
  );

  it.effect("persists pending windows and combines counters only after draining the source", () =>
    Effect.gen(function* () {
      fakes.conversation.mockReturnValueOnce(
        Effect.succeed({ counters: { ...ZERO_COUNTERS, added: 2 }, eventsRemain: true }),
      );
      fakes.conversation.mockReturnValueOnce(
        Effect.succeed({ counters: { ...ZERO_COUNTERS, added: 3 }, eventsRemain: false }),
      );
      const first = yield* AgentMemoryBackfill.process({
        ...processRequest("conversation"),
        checkpoint: { attachmentsWaited: true },
      });

      expect(first.status).toBe("pending");
      if (first.status !== "pending") return;

      expect(first.checkpoint.attachmentsWaited).toBe(false);

      const second = yield* AgentMemoryBackfill.process({
        ...processRequest("conversation"),
        checkpoint: first.checkpoint,
      });

      expect(second).toMatchObject({
        status: "succeeded",
        metrics: { added: 5, conversations: 1 },
      });
    }).pipe(Effect.provide(database)),
  );

  it.effect("keeps a deferred attachment pending until its delay and resumes the same window", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(CUTOFF);
      fakes.conversation.mockReturnValueOnce(
        Effect.succeed({
          counters: ZERO_COUNTERS,
          eventsRemain: true,
          pending: "attachments_pending",
        } satisfies MemoryExtractionOutcome),
      );
      const first = yield* AgentMemoryBackfill.process(processRequest("conversation"));

      if (first.status !== "pending") throw new Error("Expected a pending extraction");

      const early = yield* AgentMemoryBackfill.process({
        ...processRequest("conversation"),
        checkpoint: first.checkpoint,
      });

      expect(early.status).toBe("pending");
      expect(fakes.conversation).toHaveBeenCalledTimes(1);
      yield* TestClock.adjust("30 seconds");
      const finished = yield* AgentMemoryBackfill.process({
        ...processRequest("conversation"),
        checkpoint: first.checkpoint,
      });

      expect(finished.status).toBe("succeeded");
      expect(fakes.conversation).toHaveBeenLastCalledWith(
        expect.objectContaining({ attachmentsWaited: true }),
      );
    }).pipe(Effect.provide(database)),
  );

  it.effect("does not complete a busy lock or process a removed target", () =>
    Effect.gen(function* () {
      fakes.post.mockReturnValueOnce(
        Effect.succeed({
          counters: ZERO_COUNTERS,
          eventsRemain: true,
          pending: "lock_busy",
        } satisfies MemoryExtractionOutcome),
      );
      const busy = yield* AgentMemoryBackfill.process({
        ...processRequest("post"),
        parameters: { includePosts: true },
      });

      expect(busy.status).toBe("pending");
      fakes.conversationFindFirst.mockReturnValueOnce(Effect.succeed(null));
      const removed = yield* AgentMemoryBackfill.process(processRequest("conversation"));

      expect(removed).toEqual({ status: "skipped", reason: "source_unavailable" });
      expect(fakes.conversation).not.toHaveBeenCalled();
    }).pipe(Effect.provide(database)),
  );

  it.effect("waits for decision persistence and preserves a replaced decision skip", () =>
    Effect.gen(function* () {
      const persisted = yield* AgentMemoryBackfill.process(processRequest("decision"));

      expect(persisted).toEqual({ status: "succeeded", metrics: { added: 1, decisions: 1 } });
      fakes.mirror.mockReturnValueOnce(
        Effect.succeed({ status: "skipped", reason: "decision_replaced" }),
      );
      const replaced = yield* AgentMemoryBackfill.process(processRequest("decision"));

      expect(replaced).toEqual({ status: "skipped", reason: "decision_replaced" });
    }).pipe(Effect.provide(database)),
  );
});
