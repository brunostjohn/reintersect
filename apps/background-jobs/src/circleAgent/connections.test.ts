import { describe, expect, it } from "@effect/vitest";
import { ComposioError, ComposioSessionCause } from "@reintersect/effect/errors";
import {
  Composio,
  Integrations,
  RedisClientService,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { Effect, Fiber, Layer, Option, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { CONNECTIONS_LOAD_TIMEOUT, loadCircleAgentConnections } from "./connections";

const USER = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };

const turnContext = vi.hoisted(() => ({ refresh: vi.fn(), open: vi.fn() }));

vi.mock("#ai/agentTurnContext", () => ({
  refreshIntegrations: turnContext.refresh,
  openComposioTools: turnContext.open,
}));

const ServiceStubs = Layer.mergeAll(
  Layer.succeed(Composio, {} as never),
  Layer.succeed(Integrations, {} as never),
  Layer.succeed(WorkspaceIntegrations, {} as never),
  Layer.succeed(RedisClientService, {} as never),
);

const composioTools = {
  SearchConnectorTools: { description: "search" },
  ExecuteConnectorTools: { description: "execute" },
  GetConnectorToolSchemas: { description: "schemas" },
};

beforeEach(() => {
  turnContext.refresh.mockReset();
  turnContext.open.mockReset();
  turnContext.refresh.mockReturnValue(Effect.succeed("fingerprint"));
  turnContext.open.mockReturnValue(Effect.succeed({ sessions: {}, tools: composioTools }));
});

describe("loadCircleAgentConnections", () => {
  it.effect("offers only search and execute, with GitHub code changes blocked", () =>
    Effect.gen(function* () {
      const connections = yield* loadCircleAgentConnections({ user: USER });

      expect(Option.map(connections, Object.keys)).toEqual(
        Option.some(["SearchConnectorTools", "ExecuteConnectorTools"]),
      );
      expect(turnContext.refresh).toHaveBeenCalledWith(USER);
      expect(turnContext.open).toHaveBeenCalledWith(
        expect.objectContaining({
          blockGithubMutations: true,
          connectionFingerprint: "fingerprint",
          user: USER,
        }),
      );
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("continues without connections when loading fails", () =>
    Effect.gen(function* () {
      turnContext.open.mockReturnValue(
        Effect.fail(
          new ComposioError({
            cause: new ComposioSessionCause({
              operation: "session.tools",
              message: "Fixture failure",
              originalError: Option.none(),
            }),
          }),
        ),
      );

      expect(yield* loadCircleAgentConnections({ user: USER })).toEqual(Option.none());
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("continues without connections when loading takes too long", () =>
    Effect.gen(function* () {
      turnContext.refresh.mockReturnValue(Effect.never);

      const fiber = yield* Effect.fork(loadCircleAgentConnections({ user: USER }));

      yield* TestClock.adjust(CONNECTIONS_LOAD_TIMEOUT);

      expect(yield* Fiber.join(fiber)).toEqual(Option.none());
      expect(turnContext.open).not.toHaveBeenCalled();
    }).pipe(Effect.provide(ServiceStubs)),
  );
});
