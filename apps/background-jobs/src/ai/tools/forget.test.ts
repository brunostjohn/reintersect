import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { SearchSyncScheduler } from "#services/searchSync";
import { ForgetLive } from "./forget";
import { MEMORY_POLICY_GUIDANCE } from "./memoryLib";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const MEMORY_ROW = {
  id: "memory-1",
  organizationId: USER.orgId,
  scopeKey: "circle:circle-1",
  repositoryFullName: null,
  kind: "knowledge",
  text: "The deploy runs from dev.",
  contentHash: "hash",
  aboutMemberId: null,
  validUntil: null,
  extractionVersion: null,
  supersededAt: null,
  supersededById: null,
  forgottenAt: new Date("2026-09-14T10:00:00Z"),
  forgottenByMemberId: USER.memberId,
  retractedReason: null,
  createdAt: new Date("2026-09-04T10:00:00Z"),
  updatedAt: new Date("2026-09-14T10:00:00Z"),
};

const makeStubs = (forgottenIds: ReadonlyArray<string>) => {
  const forget = vi.fn(() => Effect.succeed(forgottenIds));
  const capture = vi.fn(() => Effect.void);
  const findUnique = vi.fn(() => Effect.succeed(MEMORY_ROW));
  const scheduleMemorySync = vi.fn(() => Effect.void);
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, USER),
    Layer.succeed(AgentMemory, { forget } as never),
    Layer.succeed(PrismaService, { agentMemory: { findUnique } } as never),
    Layer.succeed(AnalyticsService, { forSubject: () => ({ capture }) } as never),
    Layer.succeed(SearchSyncScheduler, {
      schedulePostSync: () => Effect.void,
      schedulePostDecisionSync: () => Effect.void,
      scheduleMemorySync,
    } as never),
  );

  return { capture, forget, layer, scheduleMemorySync };
};

describe("Forget", () => {
  it.effect("forgets one fact and captures the outcome without echoing it", () =>
    Effect.gen(function* () {
      const { capture, forget, layer, scheduleMemorySync } = makeStubs(["memory-1"]);

      const result = yield* ForgetLive({ memoryId: "memory-1", reason: "no longer true" }).pipe(
        Effect.provide(layer),
      );

      expect(result).toStrictEqual({ forgotten: true });
      expect(forget).toHaveBeenCalledWith(
        expect.objectContaining({ memoryIds: ["memory-1"], surface: "agent_tool" }),
      );
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_forgotten",
        expect.objectContaining({
          forget_surface: "agent_tool",
          scope_kind: "circle",
          kind: "knowledge",
          $insert_id: "memory-forgotten-memory-1",
        }),
      );
      expect(scheduleMemorySync).toHaveBeenCalledWith("memory-1");
      expect(JSON.stringify(result)).not.toContain("deploy");
    }),
  );

  it.effect("asks for a real id instead of acting on a placeholder", () =>
    Effect.gen(function* () {
      const { forget, layer } = makeStubs([]);

      const failure = yield* ForgetLive({ memoryId: "unknown" }).pipe(
        Effect.flip,
        Effect.provide(layer),
      );

      expect(failure.guidance).toBe(MEMORY_POLICY_GUIDANCE.forgetWithoutId);
      expect(forget).not.toHaveBeenCalled();
    }),
  );

  it.effect("succeeds quietly when the fact is already gone or out of reach", () =>
    Effect.gen(function* () {
      const { capture, layer, scheduleMemorySync } = makeStubs([]);

      const result = yield* ForgetLive({ memoryId: "memory-9" }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({ forgotten: false });
      expect(capture).not.toHaveBeenCalled();
      expect(scheduleMemorySync).not.toHaveBeenCalled();
    }),
  );
});
