<script lang="ts">
  import type {
    ModelDetails,
    ModelProviderSchema,
    ReasoningEffort,
  } from "@reintersect/effect/schema";
  import type { AgentModelSelection } from "$lib/preferences/agentModel.svelte";
  import type { ModelMenuStatus } from "./types";
  import { mutators, queries } from "@reintersect/zero";
  import { useZero, useZeroQuery } from "@reintersect/zero-svelte";
  import { createQuery } from "@tanstack/svelte-query";
  import { watch } from "runed";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { LastAgentModelStore } from "$lib/preferences/agentModel.svelte";
  import ModelMenu from "./ModelMenu.svelte";
  import { resolveSelectedModel } from "./modelMenuTree";
  import { availableModelsQueryOptions } from "./modelQueries";
  import ReasoningEffortSelector from "./ReasoningEffortSelector.svelte";

  interface Props {
    onModelChange?: (
      modelId: string,
      modelVendor: (typeof ModelProviderSchema)["Type"],
      modelReasoningEffort: ReasoningEffort | undefined,
    ) => void;
    chatId?: string;
  }

  let { onModelChange = () => {}, chatId }: Props = $props();

  const ctx = useAuthContext();
  const z = useZero();
  const convo = useZeroQuery(() =>
    chatId === undefined ? undefined : queries.ai.conversation({ id: chatId }),
  );
  const lastAgentModel = new LastAgentModelStore(ctx.userId);
  const availableModelQuery = createQuery(() => availableModelsQueryOptions(ctx.userId));

  let modelIdOverride = $state<string | null>(null);
  let modelVendorOverride = $state<(typeof ModelProviderSchema)["Type"] | null>(null);
  let modelReasoningEffortOverride = $state<ReasoningEffort | undefined>();
  let hasModelReasoningEffortOverride = $state(false);

  const modelId = $derived(modelIdOverride ?? convo.current?.modelId ?? undefined);
  const modelVendor = $derived(modelVendorOverride ?? convo.current?.modelProvider ?? undefined);
  const modelReasoningEffort = $derived(
    hasModelReasoningEffortOverride
      ? modelReasoningEffortOverride
      : (convo.current?.reasoningEffort ?? undefined),
  );

  const models = $derived(availableModelQuery.data?.models ?? []);
  const status = $derived.by((): ModelMenuStatus => {
    if (availableModelQuery.isLoading) return "loading";
    if (availableModelQuery.isError) return "error";
    if (models.length > 0) return "ready";

    return "empty";
  });
  const reasoningEffortsForSelectedModel = $derived(
    resolveSelectedModel(models, modelId)?.reasoningEfforts,
  );

  const applySelection = (selection: AgentModelSelection) => {
    modelIdOverride = selection.modelId;
    modelVendorOverride = selection.provider;
    modelReasoningEffortOverride = selection.reasoningEffort;
    hasModelReasoningEffortOverride = true;

    onModelChange(selection.modelId, selection.provider, selection.reasoningEffort);
  };

  watch([() => chatId, () => onModelChange], () => {
    modelIdOverride = null;
    modelVendorOverride = null;
    modelReasoningEffortOverride = undefined;
    hasModelReasoningEffortOverride = false;
  });

  watch(
    [() => chatId, () => onModelChange, () => availableModelQuery.data],
    ([nextChatId, , data]) => {
      if (nextChatId !== undefined || data === undefined) return;

      const selection = lastAgentModel.resolve(data.models);
      if (selection) applySelection(selection);
    },
  );

  const handleModelChange = async (model: ModelDetails) => {
    const selection = {
      modelId: model.id,
      provider: model.provider,
      reasoningEffort: model.reasoningEfforts?.[0],
    };
    applySelection(selection);
    lastAgentModel.set(selection);

    if (!chatId) return;

    const { client } = z.mutate(
      mutators.ai.setConversationModel({
        id: chatId,
        modelProvider: model.provider,
        modelId: model.id,
      }),
    );

    await client;
  };

  const handleReasoningEffortChange = async (reasoningEffort: ReasoningEffort) => {
    modelReasoningEffortOverride = reasoningEffort;
    hasModelReasoningEffortOverride = true;

    if (modelId && modelVendor) {
      onModelChange(modelId, modelVendor, reasoningEffort);
      lastAgentModel.set({ modelId, provider: modelVendor, reasoningEffort });
    }

    if (!chatId) return;

    const { client } = z.mutate(
      mutators.ai.setConversationReasoningEffort({
        id: chatId,
        reasoningEffort: reasoningEffort,
      }),
    );

    await client;
  };
</script>

<ModelMenu
  {models}
  {status}
  selectedModelId={modelId}
  selectedProvider={modelVendor}
  onSelect={(model) => void handleModelChange(model)}
/>

<ReasoningEffortSelector
  efforts={reasoningEffortsForSelectedModel}
  selectedEffort={modelReasoningEffort}
  disabled={availableModelQuery.isLoading || (chatId !== undefined && convo.current === undefined)}
  onChange={(effort) => void handleReasoningEffortChange(effort)}
/>
