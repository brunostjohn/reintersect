<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { AgentSelection } from "./agentSelection.svelte";
  import type { ModelChangeHandler } from "./modelSelection.svelte";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences/agentNoun.svelte";
  import { testIdProps } from "$lib/utils";
  import AgentMenuItems from "./AgentMenuItems.svelte";
  import { agentKindIcon, agentKindName } from "./agentKind";
  import ModelMenuItems from "./ModelMenuItems.svelte";
  import { shortModelLabel } from "./modelMenuTree";
  import { modelProviderIcon } from "./modelProviderIcon";
  import { ModelSelection } from "./modelSelection.svelte";
  import ReasoningEffortItems from "./ReasoningEffortItems.svelte";
  import { reasoningEffortLabel } from "./reasoningEffortLabel";

  interface Props {
    agent: ConversationType;
    agents?: AgentSelection;
    chatId: string | undefined;
    onModelChange: ModelChangeHandler;
  }

  const { agent, agents, chatId, onModelChange }: Props = $props();

  const agentNoun = useAgentNoun();
  const selection = new ModelSelection(() => ({ onModelChange, chatId, agent }));

  let dropdownOpen = $state(false);

  const AgentIcon = $derived(agentKindIcon(agent));
  const agentName = $derived(agentKindName(agent));
  const model = $derived(selection.selectedModel);
  const provider = $derived(selection.modelVendor ?? model?.provider);
  const ProviderIcon = $derived(provider === undefined ? undefined : modelProviderIcon(provider));
  const modelLabel = $derived(model === undefined ? selection.modelId : shortModelLabel(model));
  const effortLabel = $derived(
    selection.efforts?.length && selection.reasoningEffort
      ? reasoningEffortLabel(selection.reasoningEffort)
      : undefined,
  );
  const pickableEfforts = $derived(selection.effortDisabled ? undefined : selection.efforts);
</script>

<DropdownContextMenu.Root bind:dropdownOpen>
  <DropdownContextMenu.Area
    class="flex min-w-0"
    disabled={selection.status === "loading"}
    shouldOpen={() => false}
  >
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          disabled={selection.status === "loading"}
          variant="ghost"
          class="min-w-0 gap-1.5 rounded-full bg-transparent px-3"
          aria-haspopup="menu"
          aria-expanded={dropdownOpen}
          {...testIdProps("runSettingsTrigger")}
        >
          {#if selection.status === "loading"}
            <LoaderCircleIcon class="size-4 animate-spin" aria-hidden="true" />
            {m.agents_model_menu_loading()}
          {:else if selection.status === "error"}
            {m.agents_model_menu_unavailable()}
          {:else if selection.status === "empty"}
            {m.agents_model_menu_empty()}
          {:else}
            {#if ProviderIcon}
              <ProviderIcon class="size-4 shrink-0" aria-hidden="true" />
            {/if}
            <span class="sr-only">{agentName}</span>
            <span class="min-w-0 truncate">{modelLabel}</span>
            {#if effortLabel}
              <span
                aria-hidden="true"
                class="hidden size-1 shrink-0 rounded-full bg-muted-foreground/60 @[20rem]:block"
              ></span>
              <span class="hidden shrink-0 text-muted-foreground @[20rem]:inline"
                >{effortLabel}</span
              >
            {/if}
          {/if}
          <ChevronDownIcon
            class="hidden size-3.5 shrink-0 text-muted-foreground @[20rem]:block"
            aria-hidden="true"
          />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.agents_run_settings_label({ noun: agentNoun.title })}
    dropdownSideOffset={4}
    dropdownClass="min-w-56"
  >
    {#if agents}
      <DropdownContextMenu.Sub
        mobileTitle={m.agents_agent_menu_label({ noun: agentNoun.indefinite })}
      >
        <DropdownContextMenu.SubTrigger class="gap-2">
          <span aria-hidden="true" class="flex shrink-0"><AgentIcon class="size-4" /></span>
          <span class="min-w-0 flex-1 truncate text-start">{agentNoun.title}</span>
          <span class="min-w-0 truncate text-muted-foreground">{agentName}</span>
        </DropdownContextMenu.SubTrigger>
        <DropdownContextMenu.SubContent>
          <AgentMenuItems
            selected={agent}
            availability={agents.availability}
            onSelect={agents.select}
            onConnect={agents.connect}
          />
        </DropdownContextMenu.SubContent>
      </DropdownContextMenu.Sub>
    {/if}
    {#if selection.status === "ready"}
      <DropdownContextMenu.Sub mobileTitle={m.agents_model_menu_label()}>
        <DropdownContextMenu.SubTrigger class="gap-2">
          {#if ProviderIcon}
            <ProviderIcon class="size-4 shrink-0" aria-hidden="true" />
          {/if}
          <span class="min-w-0 flex-1 truncate text-start">{m.agents_run_settings_model()}</span>
          <span class="min-w-0 truncate text-muted-foreground">{modelLabel}</span>
        </DropdownContextMenu.SubTrigger>
        <DropdownContextMenu.SubContent>
          <ModelMenuItems
            models={selection.models}
            selectedModelId={selection.modelId}
            onSelect={(next) => void selection.selectModel(next)}
          />
        </DropdownContextMenu.SubContent>
      </DropdownContextMenu.Sub>
    {/if}
    {#if pickableEfforts?.length}
      <DropdownContextMenu.Separator />
      <ReasoningEffortItems
        efforts={pickableEfforts}
        selectedEffort={selection.reasoningEffort}
        onChange={(effort) => void selection.selectEffort(effort)}
      />
    {/if}
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
