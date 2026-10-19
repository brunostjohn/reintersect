<script lang="ts">
  import type { ReasoningEffort } from "@reintersect/effect/schema";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu, Separator } from "@reintersect/ui";
  import ReasoningEffortItems from "./ReasoningEffortItems.svelte";
  import { reasoningEffortLabel } from "./reasoningEffortLabel";

  interface Props {
    efforts: readonly ReasoningEffort[] | undefined;
    selectedEffort: ReasoningEffort | undefined;
    disabled: boolean;
    showChevron?: boolean;
    onChange: (reasoningEffort: ReasoningEffort) => void;
  }

  const { efforts, selectedEffort, disabled, showChevron = false, onChange }: Props = $props();

  let dropdownOpen = $state(false);
</script>

{#if efforts?.length}
  <Separator orientation="vertical" class="hidden h-4 shrink-0 @xl:block" />
  <DropdownContextMenu.Root bind:dropdownOpen>
    <DropdownContextMenu.Area class="flex shrink-0" {disabled} shouldOpen={() => false}>
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <Button
            {...props}
            {disabled}
            variant="ghost"
            class="shrink-0 rounded-full bg-transparent px-2.5 @xl:px-4"
            aria-haspopup="menu"
            aria-expanded={dropdownOpen}
          >
            {#if selectedEffort}
              {reasoningEffortLabel(selectedEffort)}
            {/if}
            {#if showChevron}
              <ChevronDownIcon class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            {/if}
          </Button>
        {/snippet}
      </DropdownContextMenu.Button>
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.agents_reasoning_effort_label()}
      dropdownSideOffset={4}
    >
      <ReasoningEffortItems {efforts} {selectedEffort} {onChange} />
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
{/if}
