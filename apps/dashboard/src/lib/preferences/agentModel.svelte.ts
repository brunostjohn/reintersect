import type { ConversationType } from "@reintersect/database/browser";
import type { ModelDetails } from "@reintersect/effect/schema";
import type { AgentAvailabilityByKind } from "$lib/preferences/types";
import {
  ConversationTypeSchema,
  ModelProviderSchema,
  ReasoningEffort,
} from "@reintersect/effect/schema";
import { Array, Option, pipe, Schema } from "effect";
import { PersistedState } from "runed";
import { FIXTURE_MODEL_PREFIX } from "$lib/components/agents/composer/modelMenuTree";

export const LAST_AGENT_MODEL_STORAGE_PREFIX = "reintersect::preferences::agent-model";

export const LAST_AGENT_KIND_STORAGE_PREFIX = "reintersect::preferences::agent-kind";

export const AgentModelSelectionSchema = Schema.Struct({
  modelId: Schema.String.pipe(Schema.nonEmptyString()),
  provider: ModelProviderSchema,
  reasoningEffort: Schema.optional(ReasoningEffort),
});

export type AgentModelSelection = Schema.Schema.Type<typeof AgentModelSelectionSchema>;

export const lastAgentModelStorageKey = (
  userId: string,
  conversationType: ConversationType = "reintersect",
) => {
  const key = `${LAST_AGENT_MODEL_STORAGE_PREFIX}::${userId}`;

  return conversationType === "reintersect" ? key : `${key}::${conversationType}`;
};

export const lastAgentKindStorageKey = (userId: string) =>
  `${LAST_AGENT_KIND_STORAGE_PREFIX}::${userId}`;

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

  constructor(userId: string, conversationType: ConversationType = "reintersect") {
    this.#stored = new PersistedState<unknown>(
      lastAgentModelStorageKey(userId, conversationType),
      null,
    );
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

interface ResolveAgentKindOptions {
  remembered: ConversationType | undefined;
  availability: AgentAvailabilityByKind;
}

export const resolveAgentKind = ({ remembered, availability }: ResolveAgentKindOptions) =>
  remembered !== undefined && availability[remembered] === "ready" ? remembered : "reintersect";

export class LastAgentKindStore {
  readonly #stored: PersistedState<unknown>;

  constructor(userId: string) {
    this.#stored = new PersistedState<unknown>(lastAgentKindStorageKey(userId), null);
  }

  get remembered() {
    return Option.getOrUndefined(
      Schema.decodeUnknownOption(ConversationTypeSchema)(this.#stored.current),
    );
  }

  resolve(availability: AgentAvailabilityByKind) {
    return resolveAgentKind({ remembered: this.remembered, availability });
  }

  set(conversationType: ConversationType) {
    this.#stored.current = conversationType;
  }
}
