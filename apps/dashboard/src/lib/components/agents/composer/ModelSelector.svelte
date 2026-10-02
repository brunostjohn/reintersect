<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type {
    ModelDetails,
    ModelProviderSchema,
    ReasoningEffort,
  } from "@reintersect/effect/schema";
  import type { AgentModelSelection } from "$lib/preferences/agentModel.svelte";
  import type { ModelMenuStatus } from "./types";
  import { lockedModelProvider } from "@reintersect/effect/schema";
  import { mutators, queries } from "@reintersect/zero";
  import { useZero, useZeroQuery } from "@reintersect/zero-svelte";
  import { Option } from "effect";
  import { watch } from "runed";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { DefaultAgentModelStore } from "./defaultAgentModel.svelte";
  import ModelMenu from "./ModelMenu.svelte";
  import { resolveSelectedModel } from "./modelMenuTree";
  import ReasoningEffortSelector from "./ReasoningEffortSelector.svelte";

  interface Props {
    onModelChange?: (
      modelId: string,
      modelVendor: (typeof ModelProviderSchema)["Type"],
      modelReasoningEffort: ReasoningEffort | undefined,
    ) => void;
    chatId?: string;
    agent?: ConversationType;
  }

  const { onModelChange = () => {}, chatId, agent = "reintersect" }: Props = $props();

  const ctx = useAuthContext();
  const z = useZero();
  const convo = useZeroQuery(() =>
    chatId === undefined ? undefined : queries.ai.conversation({ id: chatId }),
  );
  const defaultModel = new DefaultAgentModelStore(ctx.userId, () => agent);

  let modelIdOverride = $state<string | null>(null);
  let modelVendorOverride = $state<(typeof ModelProviderSchema)["Type"] | null>(null);
  let modelReasoningEffortOverride = $state<ReasoningEffort | undefined>();
  let hasModelReasoningEffortOverride = $state(false);

  const provider = $derived(Option.getOrUndefined(lockedModelProvider(agent)));

  const modelId = $derived(modelIdOverride ?? convo.current?.modelId ?? undefined);
  const modelVendor = $derived(modelVendorOverride ?? convo.current?.modelProvider ?? undefined);
  const modelReasoningEffort = $derived(
    hasModelReasoningEffortOverride
      ? modelReasoningEffortOverride
      : (convo.current?.reasoningEffort ?? undefined),
  );

  const models = $derived(defaultModel.models);
  const status = $derived.by((): ModelMenuStatus => {
    if (defaultModel.loading) return "loading";
    if (defaultModel.failed) return "error";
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

  watch([() => chatId, () => onModelChange, () => agent], () => {
    modelIdOverride = null;
    modelVendorOverride = null;
    modelReasoningEffortOverride = undefined;
    hasModelReasoningEffortOverride = false;
  });

  watch(
    [() => chatId, () => onModelChange, () => agent, () => defaultModel.models],
    ([nextChatId]) => {
      if (nextChatId !== undefined || !defaultModel.ready) return;

      const { selection } = defaultModel;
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
    defaultModel.remember(selection);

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
      defaultModel.remember({ modelId, provider: modelVendor, reasoningEffort });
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
  showProviderIcon={provider === undefined}
  onSelect={(model) => void handleModelChange(model)}
/>

<ReasoningEffortSelector
  efforts={reasoningEffortsForSelectedModel}
  selectedEffort={modelReasoningEffort}
  disabled={defaultModel.loading || (chatId !== undefined && convo.current === undefined)}
  onChange={(effort) => void handleReasoningEffortChange(effort)}
/>
