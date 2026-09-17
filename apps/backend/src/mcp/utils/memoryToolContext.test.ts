import type { MemoryScope } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { Effect, Layer, Ref } from "effect";
import { vi } from "vitest";
import { isContextTool, mcpConversationContext } from "#mcp/utils/memoryToolContext";

const currentUser = { userId: "user_1", memberId: "member_1", orgId: "org_1" };

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: "org_1" };

const withAgentMemory = (
  allowedScopesForMember: () => Effect.Effect<ReadonlyArray<MemoryScope>, never>,
) =>
  Layer.mergeAll(
    Layer.succeed(AgentMemory, { access: { allowedScopesForMember } } as unknown as AgentMemory),
    Layer.succeed(MemoryRepositoryAccess, {
      accessibleRepositoryIds: () =>
        Effect.succeed({ verified: new Set<string>(), degraded: false }),
      repositoryIdByFullName: () => Effect.succeedNone,
    }),
  );

describe("mcpConversationContext", () => {
  it("names the memory tools and the coding session recall", () => {
    expect(
      ["SearchMemories", "ExploreRelations", "Remember", "Forget", "RecallForCodingSession"].every(
        isContextTool,
      ),
    ).toBe(true);
    expect(isContextTool("GetCircles")).toBe(false);
  });

  it.effect("grants the member's own scopes to a memory tool call", () =>
    Effect.gen(function* () {
      const resolve = vi.fn(() => Effect.succeed([WORKSPACE_SCOPE]));

      const context = yield* mcpConversationContext({
        currentUser,
        toolName: "SearchMemories",
      }).pipe(Effect.provide(withAgentMemory(resolve)));

      expect(resolve).toHaveBeenCalledWith({ subject: currentUser });
      expect(yield* Ref.get(context.memory.allowedScopes)).toStrictEqual([WORKSPACE_SCOPE]);
      expect(context).not.toHaveProperty("conversationId");
    }),
  );

  it.effect("skips scope resolution for every other tool", () =>
    Effect.gen(function* () {
      const resolve = vi.fn(() => Effect.succeed([WORKSPACE_SCOPE]));

      const context = yield* mcpConversationContext({
        currentUser,
        toolName: "GetCircles",
      }).pipe(Effect.provide(withAgentMemory(resolve)));

      expect(resolve).not.toHaveBeenCalled();
      expect(yield* Ref.get(context.memory.allowedScopes)).toStrictEqual([]);
    }),
  );

  it.effect("grants nothing when scope resolution fails", () =>
    Effect.gen(function* () {
      const context = yield* mcpConversationContext({
        currentUser,
        toolName: "Remember",
      }).pipe(Effect.provide(withAgentMemory(() => Effect.die("database down"))));

      expect(yield* Ref.get(context.memory.allowedScopes)).toStrictEqual([]);
    }),
  );
});
