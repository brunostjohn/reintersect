import type { ModelDetails } from "@reintersect/effect/schema";
import { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import { Array, Option, pipe, Schema } from "effect";
import { PersistedState } from "runed";

export const LAST_AGENT_MODEL_STORAGE_PREFIX = "reintersect::preferences::agent-model";

export const AgentModelSelectionSchema = Schema.Struct({
  modelId: Schema.String.pipe(Schema.nonEmptyString()),
  provider: ModelProviderSchema,
  reasoningEffort: Schema.optional(ReasoningEffort),
});

export type AgentModelSelection = Schema.Schema.Type<typeof AgentModelSelectionSchema>;

export const lastAgentModelStorageKey = (userId: string) =>
  `${LAST_AGENT_MODEL_STORAGE_PREFIX}::${userId}`;

export const resolveAgentModelSelection = (models: readonly ModelDetails[], stored: unknown) => {
  const [firstAvailable] = models;
  if (!firstAvailable) return undefined;

  const remembered = pipe(
    Schema.decodeUnknownOption(AgentModelSelectionSchema)(stored),
    Option.flatMap((selection) =>
      pipe(
        models,
        Array.findFirst(
          (model) => model.id === selection.modelId && model.provider === selection.provider,
        ),
        Option.map((model) => ({ model, reasoningEffort: selection.reasoningEffort })),
      ),
    ),
    Option.getOrElse(() => ({ model: firstAvailable, reasoningEffort: undefined })),
  );
  const supportedEfforts = remembered.model.reasoningEfforts ?? [];

  return {
    modelId: remembered.model.id,
    provider: remembered.model.provider,
    reasoningEffort:
      remembered.reasoningEffort && supportedEfforts.includes(remembered.reasoningEffort)
        ? remembered.reasoningEffort
        : supportedEfforts[0],
  } satisfies AgentModelSelection;
};

export class LastAgentModelStore {
  readonly #stored: PersistedState<unknown>;

  constructor(userId: string) {
    this.#stored = new PersistedState<unknown>(lastAgentModelStorageKey(userId), null);
  }

  resolve(models: readonly ModelDetails[]) {
    return resolveAgentModelSelection(models, this.#stored.current);
  }

  get remembered() {
    return Option.getOrUndefined(
      Schema.decodeUnknownOption(AgentModelSelectionSchema)(this.#stored.current),
    );
  }

  set(selection: AgentModelSelection) {
    this.#stored.current = selection;
  }
}
