import type { ModelDetails } from "@reintersect/effect/schema";
import { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import { Array, Option, pipe, Schema } from "effect";
import { PersistedState } from "runed";
import { FIXTURE_MODEL_PREFIX } from "$lib/components/agents/composer/modelMenuTree";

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
  const realModels = models.filter((model) => !model.id.startsWith(FIXTURE_MODEL_PREFIX));
  const defaults = realModels.length > 0 ? realModels : models;
  const [firstAvailable] = defaults;
  if (!firstAvailable) return undefined;

  const [preferred] = defaults
    .filter(
      (model) =>
        model.provider === firstAvailable.provider &&
        (model.id.startsWith("claude-opus-") || /^gpt-\d+(?:\.\d+)?-sol$/.test(model.id)),
    )
    .toSorted((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));

  const remembered = pipe(
    Schema.decodeUnknownOption(AgentModelSelectionSchema)(stored),
    Option.flatMap((selection) =>
      pipe(
        defaults,
        Array.findFirst(
          (model) => model.id === selection.modelId && model.provider === selection.provider,
        ),
        Option.map((model) => ({ model, reasoningEffort: selection.reasoningEffort })),
      ),
    ),
    Option.getOrElse(() => ({ model: preferred ?? firstAvailable, reasoningEffort: undefined })),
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
