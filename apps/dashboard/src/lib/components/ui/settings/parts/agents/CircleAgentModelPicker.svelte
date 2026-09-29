<script lang="ts">
  import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
  import type { CircleAgentModelChoice } from "./circleAgentModels";
  import { m } from "@reintersect/copy/messages";
  import ModelMenu from "$lib/components/agents/composer/ModelMenu.svelte";
  import ReasoningEffortSelector from "$lib/components/agents/composer/ReasoningEffortSelector.svelte";
  import { choiceFor, choiceModel, effectiveEffort } from "./circleAgentModels";

  interface Props {
    models: readonly ModelDetails[];
    choice: CircleAgentModelChoice | undefined;
    disabled: boolean;
    onChange: (choice: CircleAgentModelChoice) => void;
  }

  const { models, choice, disabled, onChange }: Props = $props();

  const selected = $derived(choice === undefined ? undefined : choiceModel(models, choice));
  const selectedEffort = $derived(
    selected === undefined
      ? undefined
      : (effectiveEffort(selected, choice?.reasoningEffort) ?? undefined),
  );

  const selectModel = (model: ModelDetails) => {
    onChange(choiceFor(model, choice?.reasoningEffort ?? null));
  };

  const selectEffort = (reasoningEffort: ReasoningEffort) => {
    if (selected === undefined) return;

    onChange(choiceFor(selected, reasoningEffort));
  };
</script>

<div class="flex min-w-0 max-w-full items-center rounded-full bg-secondary/60">
  <ModelMenu
    {models}
    status="ready"
    selectedModelId={choice?.modelId}
    selectedProvider={choice?.provider}
    placeholder={m.agents_model_menu_label()}
    {disabled}
    onSelect={selectModel}
  />
  <ReasoningEffortSelector
    efforts={selected?.reasoningEfforts}
    {selectedEffort}
    {disabled}
    onChange={selectEffort}
  />
</div>
