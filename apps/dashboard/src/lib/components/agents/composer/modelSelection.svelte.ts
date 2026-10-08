import type { ConversationType } from "@reintersect/database/browser";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { AgentModelSelection } from "$lib/preferences/agentModel.svelte";
import type { ModelMenuStatus, ModelProvider } from "./types";
import { lockedModelProvider } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { useZero, useZeroQuery } from "@reintersect/zero-svelte";
import { Option } from "effect";
import { watch } from "runed";
import { useAuthContext } from "$lib/components/authGuard/context";
import { DefaultAgentModelStore } from "./defaultAgentModel.svelte";
import { resolveSelectedModel } from "./modelMenuTree";

export type ModelChangeHandler = (
  modelId: string,
  modelVendor: ModelProvider,
  modelReasoningEffort: ReasoningEffort | undefined,
) => void;

interface ModelSelectionInputs {
  readonly onModelChange: ModelChangeHandler;
  readonly chatId: string | undefined;
  readonly agent: ConversationType;
}

export class ModelSelection {
  readonly #inputs: () => ModelSelectionInputs;
  readonly #z = useZero();
  readonly #convo;
  readonly #defaultModel;
  #modelIdOverride = $state<string | null>(null);
  #modelVendorOverride = $state<ModelProvider | null>(null);
  #reasoningEffortOverride = $state<ReasoningEffort | undefined>();
  #hasReasoningEffortOverride = $state(false);
  readonly lockedProvider;
  readonly modelId;
  readonly modelVendor;
  readonly reasoningEffort;
  readonly status;
  readonly selectedModel;
  readonly efforts;

  constructor(inputs: () => ModelSelectionInputs) {
    const auth = useAuthContext();

    this.#inputs = inputs;
    this.#convo = useZeroQuery(() => {
      const { chatId } = inputs();

      return chatId === undefined ? undefined : queries.ai.conversation({ id: chatId });
    });
    this.#defaultModel = new DefaultAgentModelStore(auth.userId, () => inputs().agent);

    this.lockedProvider = $derived(Option.getOrUndefined(lockedModelProvider(inputs().agent)));
    this.modelId = $derived(this.#modelIdOverride ?? this.#convo.current?.modelId ?? undefined);
    this.modelVendor = $derived(
      this.#modelVendorOverride ?? this.#convo.current?.modelProvider ?? undefined,
    );
    this.reasoningEffort = $derived(
      this.#hasReasoningEffortOverride
        ? this.#reasoningEffortOverride
        : (this.#convo.current?.reasoningEffort ?? undefined),
    );
    this.status = $derived.by((): ModelMenuStatus => {
      if (this.#defaultModel.loading) return "loading";
      if (this.#defaultModel.failed) return "error";
      if (this.models.length > 0) return "ready";

      return "empty";
    });
    this.selectedModel = $derived(resolveSelectedModel(this.models, this.modelId));
    this.efforts = $derived(this.selectedModel?.reasoningEfforts);

    watch([() => inputs().chatId, () => inputs().onModelChange, () => inputs().agent], () => {
      this.#modelIdOverride = null;
      this.#modelVendorOverride = null;
      this.#reasoningEffortOverride = undefined;
      this.#hasReasoningEffortOverride = false;
    });

    watch(
      [
        () => inputs().chatId,
        () => inputs().onModelChange,
        () => inputs().agent,
        () => this.#defaultModel.models,
      ],
      ([nextChatId]) => {
        if (nextChatId !== undefined || !this.#defaultModel.ready) return;

        const { selection } = this.#defaultModel;
        if (selection) this.#apply(selection);
      },
    );
  }

  get models() {
    return this.#defaultModel.models;
  }

  get effortDisabled() {
    return (
      this.#defaultModel.loading ||
      (this.#inputs().chatId !== undefined && this.#convo.current === undefined)
    );
  }

  #apply = (selection: AgentModelSelection) => {
    this.#modelIdOverride = selection.modelId;
    this.#modelVendorOverride = selection.provider;
    this.#reasoningEffortOverride = selection.reasoningEffort;
    this.#hasReasoningEffortOverride = true;

    this.#inputs().onModelChange(selection.modelId, selection.provider, selection.reasoningEffort);
  };

  selectModel = async (model: ModelDetails) => {
    const selection = {
      modelId: model.id,
      provider: model.provider,
      reasoningEffort: model.reasoningEfforts?.[0],
    };
    const { chatId } = this.#inputs();

    this.#apply(selection);
    this.#defaultModel.remember(selection);

    if (!chatId) return;

    const { client } = this.#z.mutate(
      mutators.ai.setConversationModel({
        id: chatId,
        modelProvider: model.provider,
        modelId: model.id,
      }),
    );

    await client;
  };

  selectEffort = async (reasoningEffort: ReasoningEffort) => {
    const { chatId, onModelChange } = this.#inputs();
    const { modelId, modelVendor } = this;

    this.#reasoningEffortOverride = reasoningEffort;
    this.#hasReasoningEffortOverride = true;

    if (modelId && modelVendor) {
      onModelChange(modelId, modelVendor, reasoningEffort);
      this.#defaultModel.remember({ modelId, provider: modelVendor, reasoningEffort });
    }

    if (!chatId) return;

    const { client } = this.#z.mutate(
      mutators.ai.setConversationReasoningEffort({ id: chatId, reasoningEffort }),
    );

    await client;
  };
}
