import type { ComposioSession } from "@reintersect/effect/services";
import type { Tool } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { ComposioError, ComposioSessionCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services";
import { jsonSchema, tool } from "ai";
import { Effect, Option, Runtime } from "effect";
import { vi } from "vitest";
import { MULTI_EXECUTE_SLUG } from "./routing";
import { buildDualComposioTools } from "./wrap";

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
            tools[MULTI_EXECUTE_SLUG]?.execute?.(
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
          tools[MULTI_EXECUTE_SLUG]?.execute?.(
            { tools: [{ ...issueRead, auth: "workspace" }] },
            options,
          ),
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
        Promise.resolve(tools[MULTI_EXECUTE_SLUG]?.execute?.({ tools: [issueRead] }, options)),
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
          tools[MULTI_EXECUTE_SLUG]?.execute?.(
            { tools: [{ ...issueRead, auth: "workspace" }] },
            options,
          ),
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
          tools[MULTI_EXECUTE_SLUG]?.execute?.(
            { tools: [{ ...issueRead, auth: "user" }] },
            options,
          ),
        ),
      );

      expect(personalExecute).toHaveBeenCalledExactlyOnceWith({ tools: [issueRead] }, options);
      expect(workspaceExecute).not.toHaveBeenCalled();
    }),
  );
});
