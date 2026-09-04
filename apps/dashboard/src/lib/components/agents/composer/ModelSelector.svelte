<script lang="ts">
  import type {
    ModelDetails,
    ModelProviderSchema,
    ReasoningEffort,
  } from "@reintersect/effect/schema";
  import type { AgentModelSelection } from "$lib/preferences/agentModel.svelte";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import { Button, Dropdown } from "@reintersect/ui/components";
  import { mutators, queries } from "@reintersect/zero";
  import { useZero, useZeroQuery } from "@reintersect/zero-svelte";
  import { createQuery } from "@tanstack/svelte-query";
  import { watch } from "runed";
  import { ClaudeIcon, OpenAIIcon } from "$lib/components/agents/icons";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { LastAgentModelStore } from "$lib/preferences/agentModel.svelte";
  import { modelMenuGroups } from "./modelMenuGroups";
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

  const convo = useZeroQuery(() =>
    chatId === undefined ? undefined : queries.ai.conversation({ id: chatId }),
  );

  let modelMenuOpen = $state(false);

  let modelIdOverride = $state<string | null>(null);
  let modelVendorOverride = $state<(typeof ModelProviderSchema)["Type"] | null>(null);
  let modelReasoningEffortOverride = $state<ReasoningEffort | undefined>();
  let hasModelReasoningEffortOverride = $state(false);

  const modelId = $derived(modelIdOverride ?? convo.current?.modelId);
  const modelVendor = $derived(modelVendorOverride ?? convo.current?.modelProvider);
  const modelReasoningEffort = $derived(
    hasModelReasoningEffortOverride
      ? modelReasoningEffortOverride
      : (convo.current?.reasoningEffort ?? undefined),
  );

  const ctx = useAuthContext();
  const z = useZero();
  const lastAgentModel = new LastAgentModelStore(ctx.userId);

  const availableModelQuery = createQuery(() => availableModelsQueryOptions(ctx.userId));
  const groups = $derived(modelMenuGroups(availableModelQuery.data?.models ?? []));

  const applySelection = (selection: AgentModelSelection) => {
    modelIdOverride = selection.modelId;
    modelVendorOverride = selection.provider;
    modelReasoningEffortOverride = selection.reasoningEffort;
    hasModelReasoningEffortOverride = true;

    onModelChange(selection.modelId, selection.provider, selection.reasoningEffort);
  };

  watch(
    () => chatId,
    (nextChatId) => {
      modelIdOverride = null;
      modelVendorOverride = null;
      modelReasoningEffortOverride = undefined;
      hasModelReasoningEffortOverride = false;

      if (nextChatId !== undefined) return;

      void availableModelQuery.promise.then((data) => {
        if (chatId !== undefined) return;

        const selection = lastAgentModel.resolve(data.models);
        if (!selection) return;

        applySelection(selection);
      });
    },
  );

  const reasoningEffortsForSelectedModel = $derived(
    availableModelQuery.data?.models.find((model) => model.id === modelId)?.reasoningEfforts,
  );

  const handleModelChange = async (checked: boolean, model: ModelDetails) => {
    if (!checked) return;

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

  const handleReasoningEffortChange = async (
    checked: boolean,
    reasoningEffort: ReasoningEffort,
  ) => {
    if (!checked) return;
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

<Dropdown.Root bind:open={modelMenuOpen}>
  <Dropdown.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        disabled={availableModelQuery.isLoading || availableModelQuery.data?.models.length === 0}
        variant="ghost"
        class="min-w-0 rounded-full bg-transparent"
      >
        {#if modelVendor === "OpenAICodex"}
          <OpenAIIcon class="size-4 shrink-0" />
        {/if}

        {#if modelVendor === "AnthropicClaudeCode"}
          <ClaudeIcon class="size-4 shrink-0" />
        {/if}

        {#if modelId && availableModelQuery.data}
          <span class="truncate">
            {availableModelQuery.data.models.find((model) => model.id === modelId)?.displayName}
          </span>
        {/if}

        {#if availableModelQuery.isLoading}
          <LoaderCircleIcon class="size-4 animate-spin" />
          Loading models…
        {:else if availableModelQuery.data?.models.length === 0}
          No models available
        {/if}
      </Button>
    {/snippet}
  </Dropdown.Trigger>
  {#if modelMenuOpen}
    <Dropdown.Content
      class="min-w-48 max-h-[var(--bits-dropdown-menu-content-available-height)] overflow-y-auto overscroll-contain"
    >
      {#if availableModelQuery.data}
        <Dropdown.RadioGroup value={modelId ?? ""}>
          {#each groups as group (group.key)}
            <Dropdown.Group>
              {#if groups.length > 1}
                <Dropdown.GroupHeading>{group.label}</Dropdown.GroupHeading>
              {/if}
              {#each group.models as model (model.id)}
                <Dropdown.RadioItem
                  class="gap-2"
                  value={model.id}
                  textValue={model.displayName}
                  onSelect={() => void handleModelChange(true, model)}
                >
                  {#if model.provider === "OpenAICodex"}
                    <OpenAIIcon />
                  {/if}
                  {#if model.provider === "AnthropicClaudeCode"}
                    <ClaudeIcon />
                  {/if}
                  {model.displayName}
                </Dropdown.RadioItem>
              {/each}
            </Dropdown.Group>
          {/each}
        </Dropdown.RadioGroup>
      {/if}
    </Dropdown.Content>
  {/if}
</Dropdown.Root>

<ReasoningEffortSelector
  efforts={reasoningEffortsForSelectedModel}
  selectedEffort={modelReasoningEffort}
  disabled={availableModelQuery.isLoading}
  onChange={handleReasoningEffortChange}
/>
