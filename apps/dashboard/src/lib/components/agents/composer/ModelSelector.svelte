<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { ModelChangeHandler } from "./modelSelection.svelte";
  import ModelMenu from "./ModelMenu.svelte";
  import { ModelSelection } from "./modelSelection.svelte";
  import ReasoningEffortSelector from "./ReasoningEffortSelector.svelte";

  interface Props {
    onModelChange?: ModelChangeHandler;
    chatId?: string;
    agent?: ConversationType;
    showChevron?: boolean;
  }

  const {
    onModelChange = () => {},
    chatId,
    agent = "reintersect",
    showChevron = false,
  }: Props = $props();

  const selection = new ModelSelection(() => ({ onModelChange, chatId, agent }));
</script>

<ModelMenu
  models={selection.models}
  status={selection.status}
  selectedModelId={selection.modelId}
  selectedProvider={selection.modelVendor}
  showProviderIcon={selection.lockedProvider === undefined}
  {showChevron}
  onSelect={(model) => void selection.selectModel(model)}
/>

<ReasoningEffortSelector
  efforts={selection.efforts}
  selectedEffort={selection.reasoningEffort}
  disabled={selection.effortDisabled}
  {showChevron}
  onChange={(effort) => void selection.selectEffort(effort)}
/>
