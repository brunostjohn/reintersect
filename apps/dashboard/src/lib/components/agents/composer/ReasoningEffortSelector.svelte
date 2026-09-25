<script lang="ts">
  import type { ReasoningEffort } from "@reintersect/effect/schema";
  import CheckIcon from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu, Separator } from "@reintersect/ui";
  import { Match } from "effect";

  interface Props {
    efforts: readonly ReasoningEffort[] | undefined;
    selectedEffort: ReasoningEffort | undefined;
    disabled: boolean;
    onChange: (reasoningEffort: ReasoningEffort) => void;
  }

  const { efforts, selectedEffort, disabled, onChange }: Props = $props();

  let dropdownOpen = $state(false);

  const reasoningEffortToLabel = Match.type<ReasoningEffort>().pipe(
    Match.when(Match.is("low"), () => m.agents_reasoning_effort_low()),
    Match.when(Match.is("medium"), () => m.agents_reasoning_effort_medium()),
    Match.when(Match.is("high"), () => m.agents_reasoning_effort_high()),
    Match.when(Match.is("xhigh"), () => m.agents_reasoning_effort_xhigh()),
    Match.when(Match.is("max"), () => m.agents_reasoning_effort_max()),
    Match.exhaustive,
  );
</script>

{#if efforts?.length}
  <Separator orientation="vertical" class="h-4 shrink-0" />
  <DropdownContextMenu.Root bind:dropdownOpen>
    <DropdownContextMenu.Area class="flex min-w-0" {disabled} shouldOpen={() => false}>
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <Button
            {...props}
            {disabled}
            variant="ghost"
            class="shrink-0 rounded-full bg-transparent"
            aria-haspopup="menu"
            aria-expanded={dropdownOpen}
          >
            {#if selectedEffort}
              {reasoningEffortToLabel(selectedEffort)}
            {/if}
          </Button>
        {/snippet}
      </DropdownContextMenu.Button>
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.agents_reasoning_effort_label()}
      dropdownSideOffset={4}
    >
      <DropdownContextMenu.RadioGroup value={selectedEffort ?? ""}>
        <DropdownContextMenu.GroupHeading>
          {m.agents_reasoning_effort_label()}
        </DropdownContextMenu.GroupHeading>
        {#each efforts as reasoningEffort (reasoningEffort)}
          <DropdownContextMenu.RadioItem
            value={reasoningEffort}
            class="gap-2"
            onSelect={() => onChange(reasoningEffort)}
          >
            {#snippet children({ checked })}
              <span class="min-w-0 flex-1 truncate">{reasoningEffortToLabel(reasoningEffort)}</span>
              <CheckIcon class={cn("shrink-0", !checked && "text-transparent")} />
            {/snippet}
          </DropdownContextMenu.RadioItem>
        {/each}
      </DropdownContextMenu.RadioGroup>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
{/if}
