import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { Audience, ToolAudience } from "./audience";
import { ForgetLive } from "./forget";
import { MEMORY_POLICY_GUIDANCE } from "./memoryLib";

const { endPromiseRequests } = vi.hoisted(() => ({ endPromiseRequests: vi.fn() }));

vi.mock("#activity/cancelRequests", () => ({ endPromiseRequests }));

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

const SCOPE_KEYS: Record<string, string> = {
  "memory-1": "circle:circle-1",
  "memory-workspace": `workspace:${USER.orgId}`,
  "memory-own": `member:${USER.memberId}`,
  "memory-other-circle": "circle:circle-2",
  "memory-pair": "pair:member-1:member-2",
  "memory-other-pair": "pair:member-1:member-3",
};

interface MemoryWhere {
  readonly where: {
    readonly id: string;
    readonly organizationId: string;
    readonly scopeKey: string;
  };
}

const findMemoryInScope = ({ where }: MemoryWhere) =>
  Effect.succeed(
    where.organizationId === USER.orgId && SCOPE_KEYS[where.id] === where.scopeKey
      ? { id: where.id }
      : null,
  );

const makeStubs = (forgottenIds: ReadonlyArray<string>) => {
  endPromiseRequests.mockReset();
  endPromiseRequests.mockReturnValue(Effect.void);
  const forget = vi.fn(() => Effect.succeed(forgottenIds));
  const capture = vi.fn(() => Effect.void);
  const findUnique = vi.fn(() => Effect.succeed(MEMORY_ROW));
  const findFirst = vi.fn(findMemoryInScope);
  const scheduleMemorySync = vi.fn(() => Effect.void);
  const scheduleProfileRefresh = vi.fn(() => Effect.void);
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, USER),
    Layer.succeed(AgentMemory, { forget } as never),
    Layer.succeed(PrismaService, { agentMemory: { findFirst, findUnique } } as never),
    Layer.succeed(AnalyticsService, { forSubject: () => ({ capture }) } as never),
    Layer.succeed(SearchSyncScheduler, {
      schedulePostSync: () => Effect.void,
      schedulePostDecisionSync: () => Effect.void,
      scheduleMemorySync,
    } as never),
    Layer.succeed(MemoryScheduling, { ...memorySchedulingNoop, scheduleProfileRefresh }),
  );

  return { capture, findFirst, forget, layer, scheduleMemorySync, scheduleProfileRefresh };
};

describe("Forget", () => {
  it.effect(
    "forgets one fact, ends its Activity requests and captures the outcome without echoing it",
    () =>
      Effect.gen(function* () {
        const { capture, forget, layer, scheduleMemorySync, scheduleProfileRefresh } = makeStubs([
          "memory-1",
        ]);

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
        expect(endPromiseRequests).toHaveBeenCalledWith(["memory-1"]);
        expect(scheduleProfileRefresh.mock.calls).toStrictEqual([
          [{ bypassThrottle: true, organizationId: USER.orgId, scopeKey: "circle:circle-1" }],
        ]);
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
      const { capture, layer, scheduleMemorySync, scheduleProfileRefresh } = makeStubs([]);

      const result = yield* ForgetLive({ memoryId: "memory-9" }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({ forgotten: false });
      expect(capture).not.toHaveBeenCalled();
      expect(scheduleMemorySync).not.toHaveBeenCalled();
      expect(scheduleProfileRefresh).not.toHaveBeenCalled();
    }),
  );
});

const IN_CIRCLE = Effect.provideService(
  ToolAudience,
  Audience.Circle({
    allowedCircleIds: ["circle-1"],
    circleId: "circle-1",
    sourcePostId: "post-1",
    sourceReplyId: Option.some("reply-1"),
  }),
);

describe("Forget under a circle audience", () => {
  it.effect("forgets a fact in the circle's scope as the member who asked", () =>
    Effect.gen(function* () {
      const { capture, forget, layer, scheduleProfileRefresh } = makeStubs(["memory-1"]);

      const result = yield* ForgetLive({ memoryId: "memory-1" }).pipe(
        IN_CIRCLE,
        Effect.provide(layer),
      );

      expect(result).toStrictEqual({ forgotten: true });
      expect(forget).toHaveBeenCalledWith(
        expect.objectContaining({
          memoryIds: ["memory-1"],
          subject: USER,
          surface: "circle_agent",
        }),
      );
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_forgotten",
        expect.objectContaining({ forget_surface: "circle_agent", scope_kind: "circle" }),
      );
      expect(scheduleProfileRefresh).toHaveBeenCalledWith({
        bypassThrottle: true,
        organizationId: USER.orgId,
        scopeKey: "circle:circle-1",
      });
    }),
  );

  it.effect("refuses a fact outside the circle's scope exactly like a missing one", () =>
    Effect.gen(function* () {
      const outside = ["memory-workspace", "memory-own", "memory-other-circle"];
      const { capture, findFirst, forget, layer, scheduleMemorySync, scheduleProfileRefresh } =
        makeStubs([...outside, "memory-missing"]);
      const forgetInCircle = (memoryId: string) =>
        ForgetLive({ memoryId }).pipe(IN_CIRCLE, Effect.provide(layer));

      const missing = yield* forgetInCircle("memory-missing");
      const refused = yield* Effect.forEach(outside, forgetInCircle);

      expect(missing).toStrictEqual({ forgotten: false });
      expect(refused).toStrictEqual(outside.map(() => missing));
      expect(findFirst).toHaveBeenCalledTimes(outside.length + 1);
      expect(forget).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
      expect(scheduleMemorySync).not.toHaveBeenCalled();
      expect(scheduleProfileRefresh).not.toHaveBeenCalled();
    }),
  );
});

const IN_PAIR = Effect.provideService(
  ToolAudience,
  Audience.Pair({
    memberIds: ["member-2", USER.memberId],
    allowedCircleIds: ["circle-1"],
    sourceMessageId: "dm-message-1",
  }),
);

describe("Forget under a pair audience", () => {
  it.effect("forgets a fact remembered for the two people, asking for that pair's scope", () =>
    Effect.gen(function* () {
      const { capture, forget, layer } = makeStubs(["memory-pair"]);

      const result = yield* ForgetLive({ memoryId: "memory-pair" }).pipe(
        IN_PAIR,
        Effect.provide(layer),
      );

      expect(result).toStrictEqual({ forgotten: true });
      expect(forget).toHaveBeenCalledWith({
        memoryIds: ["memory-pair"],
        reason: null,
        subject: USER,
        surface: "dm_agent",
        scopes: [
          {
            kind: "pair",
            organizationId: USER.orgId,
            memberAId: USER.memberId,
            memberBId: "member-2",
          },
        ],
      });
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_forgotten",
        expect.objectContaining({ forget_surface: "dm_agent" }),
      );
    }),
  );

  it.effect("refuses every fact outside the pair's own memory exactly like a missing one", () =>
    Effect.gen(function* () {
      const outside = [
        "memory-1",
        "memory-workspace",
        "memory-own",
        "memory-other-circle",
        "memory-other-pair",
      ];
      const { capture, forget, layer, scheduleMemorySync } = makeStubs([
        ...outside,
        "memory-missing",
      ]);
      const forgetInPair = (memoryId: string) =>
        ForgetLive({ memoryId }).pipe(IN_PAIR, Effect.provide(layer));

      const missing = yield* forgetInPair("memory-missing");
      const refused = yield* Effect.forEach(outside, forgetInPair);

      expect(missing).toStrictEqual({ forgotten: false });
      expect(refused).toStrictEqual(outside.map(() => missing));
      expect(forget).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
      expect(scheduleMemorySync).not.toHaveBeenCalled();
    }),
  );

  it.effect("never asks for a pair's scope from an agent chat or a circle turn", () =>
    Effect.gen(function* () {
      const { forget, layer } = makeStubs(["memory-pair"]);

      yield* ForgetLive({ memoryId: "memory-pair" }).pipe(Effect.provide(layer));
      yield* ForgetLive({ memoryId: "memory-1" }).pipe(IN_CIRCLE, Effect.provide(layer));

      expect(forget).toHaveBeenCalledTimes(2);
      expect(forget).toHaveBeenNthCalledWith(1, expect.objectContaining({ scopes: [] }));
      expect(forget).toHaveBeenNthCalledWith(2, expect.objectContaining({ scopes: [] }));
    }),
  );
});
