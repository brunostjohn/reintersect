import type { ReasoningEffort } from "#schema/modelDetails";
import { ModelProvider } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import {
  GenericError,
  ModelCredentialsMissingError,
  ModelNotAvailableError,
  ReasoningEffortUnsupportedError,
} from "#errors/index";
import { UserModelCredentialsProvider } from "./context";
import {
  agentFixtureModelsEnabled,
  FIXTURE_MODEL_DETAILS,
  isFixtureModelId,
} from "./fixtureModels";

export interface ValidateModelSelectionOptions {
  readonly modelProvider: ModelProvider;
  readonly userId: string;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
}

/**
 * Both the chat request path and the generation worker must agree on whether a member may use a
 * model at the effort they asked for. They validate separately — the worker runs long after the
 * request, so credentials can be revoked in between — but they share this one definition.
 *
 * Returns the effort to hand the adapter: Claude Code tops out at `xhigh`, so `max` folds into it
 * there, while Codex exposes `max` as a level of its own above `xhigh`.
 */
export const validateModelSelection = Effect.fn(
  "UserModelCredentialsProvider.validateModelSelection",
)(function* ({ modelProvider, userId, modelId, reasoningEffort }: ValidateModelSelectionOptions) {
  const umc = yield* UserModelCredentialsProvider;

  const fixtureModels = yield* agentFixtureModelsEnabled;

  if (fixtureModels && isFixtureModelId(modelId)) {
    const fixture = FIXTURE_MODEL_DETAILS.find(
      (model) => model.id === modelId && model.provider === modelProvider,
    );

    if (fixture === undefined) {
      return yield* new ModelNotAvailableError({ provider: modelProvider, modelId });
    }

    return { reasoningEffortToUse: reasoningEffort } as const;
  }

  const credentials = yield* umc.getCredentials({ credentialsType: modelProvider, userId }).pipe(
    Effect.tapError((error) => Effect.logError("Failed to get credentials", error)),
    Effect.mapError(() => new GenericError({ message: "Failed to get credentials" })),
    Effect.flatMap(
      Option.match({
        onNone: () => new ModelCredentialsMissingError({ provider: modelProvider }),
        onSome: Effect.succeed,
      }),
    ),
  );

  const { reasoningEfforts } = yield* umc.listModels(modelProvider, credentials).pipe(
    Effect.tapError((error) => Effect.logError("Failed to list models", error)),
    Effect.mapError(() => new GenericError({ message: "Failed to list models" })),
    Effect.andThen((models) => Option.fromNullable(models.find((model) => model.id === modelId))),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new ModelNotAvailableError({ provider: modelProvider, modelId })),
    ),
  );

  const effortMismatch =
    (reasoningEffort !== undefined) !== (reasoningEfforts !== undefined) ||
    (reasoningEffort !== undefined &&
      reasoningEfforts !== undefined &&
      !reasoningEfforts.includes(reasoningEffort));

  if (effortMismatch) {
    return yield* new ReasoningEffortUnsupportedError({
      provider: modelProvider,
      modelId,
      supported: reasoningEfforts ?? Array.empty<string>(),
    });
  }

  const capsAtXhigh = modelProvider === ModelProvider.AnthropicClaudeCode;

  return {
    reasoningEffortToUse: capsAtXhigh && reasoningEffort === "max" ? "xhigh" : reasoningEffort,
  } as const;
});
