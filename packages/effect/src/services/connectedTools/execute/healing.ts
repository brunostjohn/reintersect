import type { ComposioRunOptions } from "./attempt";
import { Effect, Option } from "effect";
import { publicToolkitSlug } from "#schema/integrations";
import { accountGoneOutcome, runComposioAttempts } from "./attempt";
import { ConnectedToolExecuteCatalog } from "./catalogAccess";
import { ComposioExecuteClient } from "./client";
import {
  failedOutcome,
  requestFailureMessage,
  TOOL_VERSION_CHANGED_MESSAGE,
  TOOL_VERSION_UNAVAILABLE_MESSAGE,
  toolGoneMessage,
} from "./failures";

interface ToolGoneOptions extends ComposioRunOptions {
  readonly remove: boolean;
}

export const toolGoneOutcome = Effect.fn("connectedTools.execute.composioToolGone")(function* ({
  remove,
  ...options
}: ToolGoneOptions) {
  const catalog = yield* ConnectedToolExecuteCatalog;

  yield* Effect.when(catalog.removeTool(options.ref), () => remove);

  const didYouMean = yield* catalog.suggest(options.ref.slug, options.actor);

  return failedOutcome({ did_you_mean: didYouMean }, toolGoneMessage(didYouMean));
});

const rerunAtVersion = (options: ComposioRunOptions, version: string) =>
  runComposioAttempts(options, version).pipe(
    Effect.catchTags({
      ComposioAccountGoneError: () => accountGoneOutcome(options),
      ComposioToolGoneError: () => toolGoneOutcome({ ...options, remove: false }),
      ComposioToolVersionGoneError: () => toolGoneOutcome({ ...options, remove: false }),
    }),
  );

const healToVersion = Effect.fn("connectedTools.execute.healComposioVersion")(function* (
  options: ComposioRunOptions,
  version: string,
) {
  const catalog = yield* ConnectedToolExecuteCatalog;

  if (version === options.ref.version) {
    return failedOutcome(null, TOOL_VERSION_UNAVAILABLE_MESSAGE);
  }

  yield* catalog.updateToolVersion(options.ref, version);
  yield* Effect.annotateCurrentSpan({ "connected_tools.healed_version": version });

  return yield* Effect.if(options.ref.readOnly, {
    onTrue: () => rerunAtVersion(options, version),
    onFalse: () => Effect.succeed(failedOutcome(null, TOOL_VERSION_CHANGED_MESSAGE)),
  });
});

export const healComposioTool = Effect.fn("connectedTools.execute.healComposioTool")(function* (
  options: ComposioRunOptions,
) {
  const client = yield* ComposioExecuteClient;

  return yield* client.currentVersion(options.ref.slug).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => toolGoneOutcome({ ...options, remove: true }),
        onSome: (version) => healToVersion(options, version),
      }),
    ),
    Effect.catchTags({
      ComposioRequestError: (error) =>
        Effect.succeed(
          failedOutcome(
            null,
            requestFailureMessage({
              error,
              readOnly: true,
              app: publicToolkitSlug(options.ref.toolkit),
            }),
          ),
        ),
    }),
  );
});
