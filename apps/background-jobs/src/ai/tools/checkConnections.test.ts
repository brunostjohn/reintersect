import type { ComposioSession } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { AgentComposioSession } from "#ai/agentSession";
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

interface Harness {
  readonly layer: Layer.Layer<AgentComposioSession>;
  readonly queries: unknown[];
}

const harness = (items: unknown[]): Harness => {
  const queries: unknown[] = [];

  const layer = Layer.succeed(AgentComposioSession, {
    toolkits: (options: unknown) => {
      queries.push(options);

      return Effect.succeed({ items, cursor: undefined, totalPages: 1 });
    },
  } as unknown as ComposioSession);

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
            },
            {
              toolkitSlug: "notion",
              toolkitName: "Notion",
              isActive: false,
              isNoAuth: false,
              status: "EXPIRED",
            },
            {
              toolkitSlug: "weather",
              toolkitName: "Weather",
              isActive: false,
              isNoAuth: true,
              status: undefined,
            },
          ]);
        }),
      ),
      Effect.provide(layer),
    );
  });
});
