import type { ComposioSession } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { AgentComposioSessions } from "#ai/agentSession";
import { CheckConnectionsLive } from "./checkConnections";

const linear = {
  slug: "linear",
  name: "Linear",
  logo: "https://logo/linear",
  isNoAuth: false,
  connection: {
    isActive: true,
    connectedAccount: { id: "ca_1", status: "ACTIVE" },
  },
};

const expired = {
  slug: "notion",
  name: "Notion",
  isNoAuth: false,
  connection: {
    isActive: false,
    connectedAccount: { id: "ca_2", status: "EXPIRED" },
  },
};

const noAuth = { slug: "weather", name: "Weather", isNoAuth: true };
const webSearch = {
  slug: "composio_search",
  name: "Composio Search",
  isNoAuth: false,
  connection: { isActive: false },
};

interface Harness {
  readonly layer: Layer.Layer<AgentComposioSessions>;
  readonly queries: unknown[];
}

const sessionStub = (items: unknown[], queries: unknown[]) =>
  ({
    toolkits: (options: unknown) => {
      queries.push(options);

      return Effect.succeed({ items, cursor: undefined, totalPages: 1 });
    },
  }) as unknown as ComposioSession;

const harness = (items: unknown[], workspaceItems: unknown[] = []): Harness => {
  const queries: unknown[] = [];

  const layer = Layer.succeed(AgentComposioSessions, {
    personal: sessionStub(items, queries),
    workspace: sessionStub(workspaceItems, []),
  });

  return { layer, queries };
};

describe("CheckConnections", () => {
  it.effect("asks the session for only the toolkits the model named", () => {
    const { layer, queries } = harness([linear]);

    return CheckConnectionsLive({ toolkitSlugs: ["Linear", "NOTION"] }).pipe(
      Effect.tap(() =>
        Effect.sync(() => expect(queries).toEqual([{ toolkits: ["linear", "notion"] }])),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("translates web search at the model boundary", () => {
    const { layer, queries } = harness([webSearch]);

    return CheckConnectionsLive({ toolkitSlugs: ["web_search"] }).pipe(
      Effect.tap((results) =>
        Effect.sync(() => {
          expect(queries).toEqual([{ toolkits: ["composio_search"] }]);
          expect(results).toEqual([
            {
              toolkitSlug: "web_search",
              toolkitName: "Web search",
              isActive: false,
              isNoAuth: false,
              status: undefined,
              authType: undefined,
            },
          ]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("lists what is already connected when the model names nothing", () => {
    const { layer, queries } = harness([linear]);

    return CheckConnectionsLive({ toolkitSlugs: undefined }).pipe(
      Effect.tap(() => Effect.sync(() => expect(queries).toEqual([{ isConnected: true }]))),
      Effect.provide(layer),
    );
  });

  it.effect("separates a usable connection from an expired one and a no-auth app", () => {
    const { layer } = harness([linear, expired, noAuth]);

    return CheckConnectionsLive({ toolkitSlugs: undefined }).pipe(
      Effect.tap((results) =>
        Effect.sync(() => {
          expect(results).toEqual([
            {
              toolkitSlug: "linear",
              toolkitName: "Linear",
              isActive: true,
              isNoAuth: false,
              status: "ACTIVE",
              authType: "user",
            },
            {
              toolkitSlug: "notion",
              toolkitName: "Notion",
              isActive: false,
              isNoAuth: false,
              status: "EXPIRED",
              authType: undefined,
            },
            {
              toolkitSlug: "weather",
              toolkitName: "Weather",
              isActive: false,
              isNoAuth: true,
              status: undefined,
              authType: undefined,
            },
          ]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect(
    "marks a toolkit connected on both scopes and one connected only for the workspace",
    () => {
      const workspaceLinear = {
        slug: "linear",
        name: "Linear",
        isNoAuth: false,
        connection: { isActive: true, connectedAccount: { id: "ca_ws", status: "ACTIVE" } },
      };
      const workspacePosthog = {
        slug: "posthog",
        name: "PostHog",
        isNoAuth: false,
        connection: { isActive: true, connectedAccount: { id: "ca_ph", status: "ACTIVE" } },
      };
      const { layer } = harness([linear], [workspaceLinear, workspacePosthog]);

      return CheckConnectionsLive({ toolkitSlugs: undefined }).pipe(
        Effect.tap((results) =>
          Effect.sync(() => {
            expect(results).toEqual([
              {
                toolkitSlug: "linear",
                toolkitName: "Linear",
                isActive: true,
                isNoAuth: false,
                status: "ACTIVE",
                authType: "both",
              },
              {
                toolkitSlug: "posthog",
                toolkitName: "PostHog",
                isActive: true,
                isNoAuth: false,
                status: "ACTIVE",
                authType: "workspace",
              },
            ]);
          }),
        ),
        Effect.provide(layer),
      );
    },
  );
});
