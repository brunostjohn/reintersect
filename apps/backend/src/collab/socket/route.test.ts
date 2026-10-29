import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Array, ConfigProvider, Effect, Layer, Option, Predicate, pipe } from "effect";
import { CollabHost } from "#collab/host/hocuspocus";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { CollabRoutes, CollabSocketAuth } from "#collab/socket/route";
import { allowedOrigin } from "#cors";

const ORIGIN = pipe(
  [process.env.STACK_DASHBOARD_URL, "http://localhost:5173", "https://app.reintersect.com"],
  Array.filter(Predicate.isString),
  Array.findFirst(allowedOrigin),
  Option.getOrThrow,
);

interface FixtureOptions {
  readonly secret: string | null;
  readonly draining: boolean;
}

const routesFor = ({ secret, draining }: FixtureOptions) => {
  const authenticated: Array<string> = [];
  const config = ConfigProvider.fromMap(
    new Map(secret === null ? [] : [["STORY_COLLAB_TICKET_SECRET", secret]]),
  );
  const socketAuth = CollabSocketAuth.make({
    authenticate: () =>
      Effect.sync(() => authenticated.push("attempt")).pipe(
        Effect.zipRight(Effect.dieMessage("The refused upgrade never authenticates")),
      ),
  });
  const registry = { draining: Effect.succeed(draining) } as unknown as StoryOwnerRegistry;
  const routes = HttpLayerRouter.addAll(CollabRoutes).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        Layer.succeed(CollabSocketAuth, socketAuth),
        Layer.succeed(StoryOwnerRegistry, registry),
        Layer.succeed(CollabHost, {} as unknown as CollabHost),
        Layer.setConfigProvider(config),
      ),
    ),
  );

  return { routes, authenticated };
};

const upgrade = (options: FixtureOptions, origin: string | null) => {
  const { routes, authenticated } = routesFor(options);

  return Effect.acquireUseRelease(
    Effect.sync(() => HttpLayerRouter.toWebHandler(routes, { disableLogger: true })),
    ({ handler }) =>
      Effect.promise(() =>
        handler(
          new Request("https://backend.internal/collab", {
            method: "GET",
            headers: {
              upgrade: "websocket",
              connection: "Upgrade",
              ...(origin === null ? {} : { origin }),
            },
          }),
        ),
      ).pipe(Effect.map((response) => ({ status: response.status, authenticated }))),
    ({ dispose }) => Effect.promise(dispose),
  );
};

describe("collab websocket route", () => {
  it.effect("answers 503 before authenticating when the ticket secret is missing", () =>
    Effect.gen(function* () {
      const missing = yield* upgrade({ secret: null, draining: false }, ORIGIN);
      const empty = yield* upgrade({ secret: "", draining: false }, ORIGIN);

      expect(missing).toEqual({ status: 503, authenticated: [] });
      expect(empty).toEqual({ status: 503, authenticated: [] });
    }),
  );

  it.effect("answers 503 while the replica drains its stories", () =>
    Effect.gen(function* () {
      const draining = yield* upgrade({ secret: "ticket-secret", draining: true }, ORIGIN);

      expect(draining).toEqual({ status: 503, authenticated: [] });
    }),
  );

  it.effect("refuses an unknown or missing origin", () =>
    Effect.gen(function* () {
      const foreign = yield* upgrade({ secret: null, draining: false }, "https://evil.example");
      const missing = yield* upgrade({ secret: null, draining: false }, null);

      expect(foreign).toEqual({ status: 403, authenticated: [] });
      expect(missing).toEqual({ status: 403, authenticated: [] });
    }),
  );
});
