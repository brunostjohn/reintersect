import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails, ReasoningEffort } from "#schema/modelDetails";
import type { CredentialOwner } from "#types/modelAuth";
import { Array, Effect, Option } from "effect";
import { ModelNotAvailableError, ReasoningEffortUnsupportedError } from "#errors/index";
import {
  agentFixtureModelsEnabled,
  FIXTURE_MODEL_DETAILS,
  isFixtureModelId,
} from "./fixtureModels";
import { listUserModels } from "./modelList";
import { resolveCheapModel } from "./resolveCheapModel";

export interface ValidateModelSelectionOptions {
  readonly modelProvider: ModelProvider;
  readonly owner: CredentialOwner;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
}

const FALLBACK_REQUIRED_EFFORT: ReasoningEffort = "low";

const defaultedEffort = (model: ModelDetails, requested: ReasoningEffort | undefined) =>
  requested ??
  Option.getOrUndefined(
    Option.flatMap(Option.fromNullable(model.reasoningEfforts), (supported) =>
      Array.findFirst(supported, (effort) => effort === model.defaultReasoningEffort).pipe(
        Option.orElse(() =>
          Array.findFirst(supported, (effort) => effort === FALLBACK_REQUIRED_EFFORT),
        ),
        Option.orElse(() => Array.head(supported)),
      ),
    ),
  );

/**
 * Both the chat request path and the generation worker must agree on whether a member may use a
 * model at the effort they asked for. They validate separately, because the worker runs long after
 * the request and credentials can be revoked in between, but they share this one definition.
 */
export const validateModelSelection = Effect.fn(
  "UserModelCredentialsProvider.validateModelSelection",
)(function* ({ modelProvider, owner, modelId, reasoningEffort }: ValidateModelSelectionOptions) {
  const fixtureModels = yield* agentFixtureModelsEnabled;

  if (fixtureModels && isFixtureModelId(modelId)) {
    const fixture = FIXTURE_MODEL_DETAILS.find(
      (model) => model.id === modelId && model.provider === modelProvider,
    );

    if (fixture === undefined) {
      return yield* new ModelNotAvailableError({ provider: modelProvider, modelId });
    }

    return {
      reasoningEffortToUse: defaultedEffort(fixture, reasoningEffort),
      contextWindow: fixture.contextWindow,
      cheapModel: fixture,
      model: fixture,
    } as const;
  }

  const { models } = yield* listUserModels({ provider: modelProvider, owner });

  const selected = yield* Option.fromNullable(models.find((model) => model.id === modelId)).pipe(
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new ModelNotAvailableError({ provider: modelProvider, modelId })),
    ),
  );

  const { reasoningEfforts } = selected;
  const effort = defaultedEffort(selected, reasoningEffort);

  const effortMismatch =
    (effort !== undefined) !== (reasoningEfforts !== undefined) ||
    (effort !== undefined && reasoningEfforts !== undefined && !reasoningEfforts.includes(effort));

  if (effortMismatch) {
    return yield* new ReasoningEffortUnsupportedError({
      provider: modelProvider,
      modelId,
      supported: reasoningEfforts ?? Array.empty<string>(),
    });
  }

  return {
    reasoningEffortToUse: effort,
    contextWindow: selected.contextWindow,
    cheapModel: Option.getOrElse(resolveCheapModel(modelProvider, models), () => selected),
    model: selected,
  } as const;
});
