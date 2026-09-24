import type { Tool } from "@effect/ai";
import { Toolkit } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { asSchema } from "ai";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";
import { Remember } from "./remember";

const RememberToolkit = Toolkit.make(Remember);

const fixture = Effect.gen(function* () {
  const runtime = yield* Effect.runtime();
  const remember = vi.fn((_input: Tool.Parameters<typeof Remember>) =>
    Effect.succeed({
      remembered: true,
      memoryId: "memory-fixture",
      storedScope: "workspace" as const,
    }),
  );
  const dependencies = Layer.mergeAll(
    Layer.succeed(CurrentUser, { memberId: "member", orgId: "workspace", userId: "user" }),
    Layer.succeed(AgentMemory, {} as AgentMemory),
    Layer.succeed(AgentConversationContext, {} as never),
    Layer.succeed(MemoryRepositoryAccess, {} as never),
    Layer.succeed(GithubCoding, {} as GithubCoding),
    Layer.succeed(AnalyticsService, {} as AnalyticsService),
    Layer.succeed(SearchSyncScheduler, {} as never),
    Layer.succeed(PrismaService, {} as PrismaService),
  );
  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: RememberToolkit,
    runtime,
    transformToolEffect: (effect) => effect.pipe(Effect.provide(dependencies)),
  }).pipe(Effect.provide(RememberToolkit.toLayer(Effect.succeed({ Remember: remember }))));

  return { remember, tool: tools.Remember };
});

describe("Remember AI adapter and registered handler", () => {
  it.effect("drops the blank optional arguments a model fills in", () =>
    Effect.gen(function* () {
      const { remember, tool } = yield* fixture;
      const schema = asSchema(tool.inputSchema);
      const jsonSchema = yield* Effect.promise(async () => schema.jsonSchema);

      expect(jsonSchema.required).toEqual(expect.arrayContaining(["text", "kind", "scope"]));

      const decoded = yield* Effect.promise(async () =>
        schema.validate?.({
          text: "Playwright needs install-deps.",
          kind: "knowledge",
          scope: "workspace",
          repositoryId: "",
          repository: "",
          circleId: null,
          aboutMemberId: " ",
        }),
      );

      expect(decoded?.success).toBe(true);
      if (decoded?.success !== true) return yield* Effect.die("Expected valid Remember input");

      yield* Effect.promise(async () =>
        tool.execute(decoded.value, { toolCallId: "remember-call", messages: [], context: {} }),
      );

      expect(remember).toHaveBeenCalledTimes(1);
      expect(Object.keys(remember.mock.calls.at(-1)?.[0] ?? {}).sort()).toStrictEqual([
        "kind",
        "scope",
        "text",
      ]);
    }),
  );
});
