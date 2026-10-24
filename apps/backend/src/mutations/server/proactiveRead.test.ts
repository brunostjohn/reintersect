import { describe, expect, it } from "@effect/vitest";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { proactiveReadServerMutators } from "#mutations/server/proactiveRead";

const toggleEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captured = yield* posthog.getCapturedEvents;

  return captured
    .filter(({ event }) => event === "circle_agent_proactive_read_toggled")
    .map(({ properties }) => properties);
});

describe("[zero.server] proactiveRead.set", () => {
  it.effect(
    "captures each change, names the toolkit only for Composio, and skips a repeated choice",
    Effect.fn(
      function* () {
        yield* runMutator(proactiveReadServerMutators.set, {
          args: { source: "composio", key: "github", enabled: true },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(proactiveReadServerMutators.set, {
          args: { source: "composio", key: "github", enabled: true },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(proactiveReadServerMutators.set, {
          args: { source: "mcp", key: "mcpconnector000000001", enabled: true },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(proactiveReadServerMutators.set, {
          args: { source: "composio", key: "github", enabled: false },
          ctx: BRUNO_CTX,
        });

        const events = yield* toggleEvents;

        expect(events).toMatchObject([
          { source: "composio", toolkit_slug: "github", enabled: true },
          { source: "mcp", enabled: true },
          { source: "composio", toolkit_slug: "github", enabled: false },
        ]);
        expect(events[1]?.toolkit_slug).toBeUndefined();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures nothing when turning off a source that was never on",
    Effect.fn(
      function* () {
        yield* runMutator(proactiveReadServerMutators.set, {
          args: { source: "integration", key: "linear", enabled: false },
          ctx: BRUNO_CTX,
        });

        expect(yield* toggleEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
