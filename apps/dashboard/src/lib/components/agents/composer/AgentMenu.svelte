<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { AgentAvailabilityByKind } from "$lib/preferences/types";
  import type { HarnessKind } from "./types";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences/agentNoun.svelte";
  import AgentMenuItems from "./AgentMenuItems.svelte";
  import { agentKindIcon, agentKindName } from "./agentKind";

  interface Props {
    selected: ConversationType;
    availability: AgentAvailabilityByKind;
    onSelect: (kind: ConversationType) => void;
    onConnect: (kind: HarnessKind) => void;
    showChevron?: boolean;
  }

  const { selected, availability, onSelect, onConnect, showChevron = false }: Props = $props();

  const agentNoun = useAgentNoun();

  let dropdownOpen = $state(false);

  const SelectedIcon = $derived(agentKindIcon(selected));
  const selectedName = $derived(agentKindName(selected));
</script>

<DropdownContextMenu.Root bind:dropdownOpen>
  <DropdownContextMenu.Area class="flex shrink-0" shouldOpen={() => false}>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class="shrink-0 rounded-full bg-transparent px-2.5 @xl:px-4"
          aria-haspopup="menu"
          aria-expanded={dropdownOpen}
          aria-label={m.agents_agent_menu_trigger_label({ noun: agentNoun.title, agent: selectedName })}
        >
          <span aria-hidden="true" class="flex shrink-0"><SelectedIcon class="size-4" /></span>
          <span class="sr-only @xl:not-sr-only">{selectedName}</span>
          {#if showChevron}
            <ChevronDownIcon class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          {/if}
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.agents_agent_menu_label({ noun: agentNoun.indefinite })}
    dropdownSideOffset={4}
    dropdownClass="min-w-44"
  >
    <AgentMenuItems {selected} {availability} {onSelect} {onConnect} />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
