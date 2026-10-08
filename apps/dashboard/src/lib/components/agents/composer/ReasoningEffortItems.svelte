<script lang="ts">
  import type { ReasoningEffort } from "@reintersect/effect/schema";
  import CheckIcon from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu } from "@reintersect/ui";
  import { reasoningEffortLabel } from "./reasoningEffortLabel";

  interface Props {
    efforts: readonly ReasoningEffort[];
    selectedEffort: ReasoningEffort | undefined;
    onChange: (reasoningEffort: ReasoningEffort) => void;
  }

  const { efforts, selectedEffort, onChange }: Props = $props();
</script>

<DropdownContextMenu.RadioGroup value={selectedEffort ?? ""}>
  <DropdownContextMenu.GroupHeading
    >{m.agents_reasoning_effort_label()}</DropdownContextMenu.GroupHeading
  >
  {#each efforts as reasoningEffort (reasoningEffort)}
    <DropdownContextMenu.RadioItem
      value={reasoningEffort}
      class="gap-2"
      onSelect={() => onChange(reasoningEffort)}
    >
      {#snippet children({ checked })}
        <span class="min-w-0 flex-1 truncate">{reasoningEffortLabel(reasoningEffort)}</span>
        <CheckIcon class={cn("shrink-0", !checked && "text-transparent")} />
      {/snippet}
    </DropdownContextMenu.RadioItem>
  {/each}
</DropdownContextMenu.RadioGroup>
