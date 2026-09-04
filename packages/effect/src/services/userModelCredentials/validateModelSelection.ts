import { ModelProvider } from "@reintersect/database";
import { Array, Duration, Effect, Option, Schema } from "effect";
import {
  GenericError,
  ModelCredentialsMissingError,
  ModelNotAvailableError,
  ReasoningEffortUnsupportedError,
} from "#errors/index";
import { ModelDetails, type ReasoningEffort } from "#schema/modelDetails";
import { RedisClientService } from "#services/redis";
import { UserModelCredentialsProvider } from "./context";
import {
  agentFixtureModelsEnabled,
  FIXTURE_MODEL_DETAILS,
  isFixtureModelId,
} from "./fixtureModels";
import { resolveCheapModel } from "./resolveCheapModel";

export interface ValidateModelSelectionOptions {
  readonly modelProvider: ModelProvider;
  readonly userId: string;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
}

const MODEL_LIST_TTL = Duration.hours(1);

const CachedModelList = Schema.Array(ModelDetails);

const modelListKey = (provider: ModelProvider, credentialsId: string) =>
  `reintersect::{models}::${provider}::${credentialsId}`;

const readCachedModels = Effect.fn("UserModelCredentials.modelList.read")(function* (key: string) {
  const redis = yield* RedisClientService;

  const cached = yield* redis
    .get(key)
    .pipe(
      Effect.catchTag("RedisError", (error) =>
        Effect.logWarning("Failed to read the cached model list", error).pipe(Effect.as(null)),
      ),
    );

  return Option.fromNullable(cached).pipe(
    Option.flatMap(Schema.decodeUnknownOption(Schema.parseJson(CachedModelList))),
  );
});

const writeCachedModels = Effect.fn("UserModelCredentials.modelList.write")(function* (
  key: string,
  models: readonly ModelDetails[],
) {
  const redis = yield* RedisClientService;

  yield* redis
    .set(key, models, { expire: MODEL_LIST_TTL })
    .pipe(
      Effect.catchTag("RedisError", (error) =>
        Effect.logWarning("Failed to cache the model list", error),
      ),
    );
});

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

    return {
      reasoningEffortToUse: reasoningEffort,
      contextWindow: fixture.contextWindow,
      cheapModel: fixture,
      model: fixture,
    } as const;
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

  const cacheKey = modelListKey(modelProvider, credentials.id);

  const cached = yield* readCachedModels(cacheKey);

  const models = yield* Option.match(cached, {
    onNone: () =>
      umc.listModels(modelProvider, credentials).pipe(
        Effect.tapError((error) => Effect.logError("Failed to list models", error)),
        Effect.mapError(() => new GenericError({ message: "Failed to list models" })),
        Effect.tap((fetched) => writeCachedModels(cacheKey, fetched)),
      ),
    onSome: Effect.succeed,
  });

  const selected = yield* Option.fromNullable(models.find((model) => model.id === modelId)).pipe(
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new ModelNotAvailableError({ provider: modelProvider, modelId })),
    ),
  );

  const { reasoningEfforts } = selected;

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
    contextWindow: selected.contextWindow,
    cheapModel: Option.getOrElse(resolveCheapModel(modelProvider, models), () => selected),
    model: selected,
  } as const;
});
