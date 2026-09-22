import type { ComposioSession } from "@reintersect/effect/services";
import type { Tool } from "ai";
import type { DualComposioSessions } from "#ai/agentSession";
import { describe, expect, it } from "@effect/vitest";
import { ComposioError, ComposioSessionCause } from "@reintersect/effect/errors";
import { publicConnectorToolName } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { jsonSchema, tool } from "ai";
import { Effect, Layer, Option, Runtime } from "effect";
import { vi } from "vitest";
import { MULTI_EXECUTE_SLUG } from "./routing";
import { buildDualComposioTools } from "./wrap";

const EXECUTE_TOOL = publicConnectorToolName(MULTI_EXECUTE_SLUG);
const issueRead = { tool_slug: "LINEAR_GET_ISSUE", arguments: { id: "REI-123" } };
const options = { toolCallId: "linear-read", messages: [], context: {} };
const providerResult = { successful: true, data: { identifier: "REI-123" }, error: null };

const fixture = (
  workspaceResult: Effect.Effect<unknown, ComposioError> = Effect.succeed(providerResult),
) => {
  const personalExecute = vi.fn(async () => providerResult);
  const workspaceExecute = vi.fn(() => workspaceResult);
  const toolkits = () =>
    Effect.succeed({
      items: [{ name: "Linear", slug: "linear", isNoAuth: false, connection: { isActive: true } }],
    });
  const tools = () =>
    Effect.succeed({
      [MULTI_EXECUTE_SLUG]: tool({
        inputSchema: jsonSchema({ type: "object" }),
        execute: personalExecute,
      }),
    });
  const program = buildDualComposioTools({
    blockGithubMutations: false,
    runtime: Runtime.defaultRuntime,
    authTypesCacheKey: "linear-reference-test",
    sessions: {
      personal: { tools, toolkits } as unknown as ComposioSession,
      workspace: { toolkits, execute: workspaceExecute } as unknown as ComposioSession,
    },
  }).pipe(
    Effect.provideService(RedisClientService, {
      get: () => Effect.succeed(null),
      set: () => Effect.succeed("OK"),
    } as unknown as RedisClientService),
  );

  return { program, personalExecute, workspaceExecute };
};

describe("Linear connected-app execution", () => {
  it.effect(
    "reports workspace transport failure without retrying through the personal account",
    () =>
      Effect.gen(function* () {
        const failure = new ComposioError({
          cause: new ComposioSessionCause({
            operation: "session.execute",
            message: "Fixture transport failure",
            originalError: Option.none(),
          }),
        });
        const { program, personalExecute, workspaceExecute } = fixture(Effect.fail(failure));
        const tools: Record<string, Tool> = yield* program;
        const result = yield* Effect.promise(() =>
          Promise.resolve(
            tools[EXECUTE_TOOL]?.execute?.(
              { tools: [{ ...issueRead, auth: "workspace" }] },
              options,
            ),
          ),
        );

        expect(result).toMatchObject({ successful: false, data: null, error: expect.any(String) });
        expect(workspaceExecute).toHaveBeenCalledTimes(1);
        expect(personalExecute).not.toHaveBeenCalled();
      }),
  );

  it.effect("returns a provider-reported failure unchanged", () =>
    Effect.gen(function* () {
      const failure = { successful: false, data: null, error: "Issue is inaccessible" };
      const { program, personalExecute, workspaceExecute } = fixture(Effect.succeed(failure));
      const tools: Record<string, Tool> = yield* program;
      const result = yield* Effect.promise(() =>
        Promise.resolve(
          tools[EXECUTE_TOOL]?.execute?.({ tools: [{ ...issueRead, auth: "workspace" }] }, options),
        ),
      );

      expect(result).toEqual(failure);
      expect(workspaceExecute).toHaveBeenCalledTimes(1);
      expect(personalExecute).not.toHaveBeenCalled();
    }),
  );

  it.effect("rejects ambiguous auth without executing either connected account", () =>
    Effect.gen(function* () {
      const { program, personalExecute, workspaceExecute } = fixture();
      const tools: Record<string, Tool> = yield* program;
      const result = yield* Effect.promise(() =>
        Promise.resolve(tools[EXECUTE_TOOL]?.execute?.({ tools: [issueRead] }, options)),
      );

      expect(result).toMatchObject({ successful: false, data: null });
      expect(personalExecute).not.toHaveBeenCalled();
      expect(workspaceExecute).not.toHaveBeenCalled();
    }),
  );

  it.effect("executes explicit workspace reads once and strips only the routing auth", () =>
    Effect.gen(function* () {
      const { program, personalExecute, workspaceExecute } = fixture();
      const tools: Record<string, Tool> = yield* program;
      const result = yield* Effect.promise(() =>
        Promise.resolve(
          tools[EXECUTE_TOOL]?.execute?.({ tools: [{ ...issueRead, auth: "workspace" }] }, options),
        ),
      );

      expect(result).toEqual(providerResult);
      expect(personalExecute).not.toHaveBeenCalled();
      expect(workspaceExecute).toHaveBeenCalledExactlyOnceWith({
        toolSlug: MULTI_EXECUTE_SLUG,
        arguments: { tools: [issueRead], sync_response_to_workbench: false },
      });
    }),
  );

  it.effect("preserves explicit personal routing when both accounts have Linear", () =>
    Effect.gen(function* () {
      const { program, personalExecute, workspaceExecute } = fixture();
      const tools: Record<string, Tool> = yield* program;

      yield* Effect.promise(() =>
        Promise.resolve(
          tools[EXECUTE_TOOL]?.execute?.({ tools: [{ ...issueRead, auth: "user" }] }, options),
        ),
      );

      expect(personalExecute).toHaveBeenCalledExactlyOnceWith({ tools: [issueRead] }, options);
      expect(workspaceExecute).not.toHaveBeenCalled();
    }),
  );
});

const sessionTool = (slug: string) => ({
  description: `${slug} description`,
  execute: async () => ({ slug }),
});

const SESSION_TOOLS = {
  COMPOSIO_SEARCH_TOOLS: sessionTool("COMPOSIO_SEARCH_TOOLS"),
  COMPOSIO_MULTI_EXECUTE_TOOL: sessionTool("COMPOSIO_MULTI_EXECUTE_TOOL"),
  COMPOSIO_GET_TOOL_SCHEMAS: sessionTool("COMPOSIO_GET_TOOL_SCHEMAS"),
  COMPOSIO_MANAGE_CONNECTIONS: sessionTool("COMPOSIO_MANAGE_CONNECTIONS"),
  LINEAR_LIST_ISSUES: sessionTool("LINEAR_LIST_ISSUES"),
};

const renameSessions = {
  personal: { tools: () => Effect.succeed(SESSION_TOOLS) },
  workspace: { execute: () => Effect.succeed({ successful: true }) },
} as unknown as DualComposioSessions;

const RedisTest = Layer.succeed(RedisClientService, {} as unknown as RedisClientService);

const buildRenamedTools = Effect.gen(function* () {
  const runtime = yield* Effect.runtime<never>();

  return yield* buildDualComposioTools({
    blockGithubMutations: false,
    sessions: renameSessions,
    runtime,
    authTypesCacheKey: "test-key",
  });
}).pipe(Effect.provide(RedisTest));

describe("buildDualComposioTools", () => {
  it.effect("exposes the meta tools under their product-neutral names", () =>
    Effect.gen(function* () {
      const tools = yield* buildRenamedTools;

      expect(Object.keys(tools)).toEqual([
        "SearchConnectorTools",
        "ExecuteConnectorTools",
        "GetConnectorToolSchemas",
        "ManageConnections",
        "LINEAR_LIST_ISSUES",
      ]);
    }),
  );

  it.effect("keeps the renamed search and execute tools runnable", () =>
    Effect.gen(function* () {
      const tools = yield* buildRenamedTools;

      expect(tools.SearchConnectorTools?.execute).toBeTypeOf("function");
      expect(tools.ExecuteConnectorTools?.execute).toBeTypeOf("function");
      expect(tools.SearchConnectorTools?.description).toBe("COMPOSIO_SEARCH_TOOLS description");
    }),
  );

  it.effect("leaves connected-app tool slugs unchanged", () =>
    Effect.gen(function* () {
      const tools = yield* buildRenamedTools;

      expect(tools.LINEAR_LIST_ISSUES).toBe(SESSION_TOOLS.LINEAR_LIST_ISSUES);
    }),
  );
});
