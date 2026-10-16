import type { ComposioToolRef, ConnectedToolActor } from "#services/connectedTools/types";
import type { ComposioConnectionsRead, ComposioTarget } from "./types";
import { type Duration, Effect, Either } from "effect";
import { accountGoneOutcome, runComposioAttempts } from "./attempt";
import { ACCOUNTS_UNAVAILABLE_MESSAGE, failedOutcome } from "./failures";
import { healComposioTool } from "./healing";
import { noAuthRoute, routeComposioItem } from "./routing";

export interface ExecuteComposioItemOptions {
  readonly ref: ComposioToolRef;
  readonly actor: ConnectedToolActor;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly auth: unknown;
  readonly connections: ComposioConnectionsRead;
  readonly timeout: Duration.Duration;
}

const runRouted = (options: ExecuteComposioItemOptions, target: ComposioTarget) => {
  const run = {
    ref: options.ref,
    actor: options.actor,
    target,
    arguments: options.arguments,
    timeout: options.timeout,
  };

  return runComposioAttempts(run, options.ref.version).pipe(
    Effect.catchTags({
      ComposioAccountGoneError: () => accountGoneOutcome(run),
      ComposioToolGoneError: () => healComposioTool(run),
      ComposioToolVersionGoneError: () => healComposioTool(run),
    }),
  );
};

export const executeComposioItem = Effect.fn("connectedTools.execute.composioItem")(
  function* (options: ExecuteComposioItemOptions) {
    const route = yield* Effect.if(options.ref.noAuth, {
      onTrue: () => Effect.succeed(noAuthRoute(options.actor)),
      onFalse: () =>
        Effect.map(options.connections, (connections) =>
          routeComposioItem({ ...options, connections }),
        ),
    });

    const outcome = yield* Either.match(route, {
      onLeft: (message) => Effect.succeed(failedOutcome(null, message)),
      onRight: (target) => runRouted(options, target),
    });

    yield* Effect.annotateCurrentSpan({
      "connected_tools.slug": options.ref.slug,
      "connected_tools.toolkit": options.ref.toolkit,
      "connected_tools.status": outcome.status,
    });

    return outcome;
  },
  Effect.catchTags({
    ConnectorCatalogFetchError: () =>
      Effect.succeed(failedOutcome(null, ACCOUNTS_UNAVAILABLE_MESSAGE)),
  }),
);
