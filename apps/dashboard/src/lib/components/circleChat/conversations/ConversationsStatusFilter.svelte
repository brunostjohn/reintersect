<script lang="ts">
  import type { CircleStatusOption, ConversationPhase } from "$lib/components/circleChat/types";
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { LOOP_PHASES } from "@reintersect/effect/schema";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { Array } from "effect";
  import { phaseLabel } from "$lib/components/circleChat/primitives";
  import { statusFilterLabel } from "./conversationsFilters";

  interface Props {
    value: string | null;
    statuses: ReadonlyArray<CircleStatusOption>;
    onchange: (value: string | null) => void;
  }

  const { value, statuses, onchange }: Props = $props();

  const ANY = "any";

  const active = $derived(Array.filter(statuses, (status) => status.state === "active"));
  const groups = $derived(
    Array.map(LOOP_PHASES, (phase) => ({
      phase,
      statuses: Array.filter(active, (status) => status.phase === phase && status.id !== null),
    })),
  );
  const selectedLabel = $derived(
    statusFilterLabel(value, active) ?? m.circle_chat_views_conversations_status_filter(),
  );
</script>

{#snippet radio(
  option: string,
  label: string,
  indented: boolean,
  phase: ConversationPhase | null,
)}
  <DropdownContextMenu.RadioItem
    value={option}
    aria-label={label}
    class="gap-2"
    onSelect={() => onchange(option === ANY ? null : option)}
  >
    {#snippet children({ checked })}
      {#if phase}
        <PhaseGlyph {phase} />
      {/if}
      <span class={cn("min-w-0 flex-1 truncate", indented && "pl-[22px]")} title={label}>
        {label}
      </span>
      <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
    {/snippet}
  </DropdownContextMenu.RadioItem>
{/snippet}

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class={cn(
            "h-8 shrink-0 gap-1 rounded-md px-2.5 text-[13px] font-medium [@media(pointer:coarse)]:h-9",
            value === null
              ? "text-muted-foreground hover:text-foreground"
              : "bg-muted text-foreground hover:bg-muted",
          )}
          aria-label={m.circle_chat_views_conversations_status_menu()}
          data-conversations-status-filter=""
        >
          <span class="max-w-[9rem] truncate" title={selectedLabel}>{selectedLabel}</span>
          <ChevronDown class="size-3.5 text-muted-foreground" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.circle_chat_views_conversations_status_menu()}
    dropdownAlign="start"
    dropdownSideOffset={6}
    dropdownClass="max-h-96 min-w-56 max-w-72 overflow-y-auto"
  >
    <DropdownContextMenu.RadioGroup value={value ?? ANY}>
      {@render radio(ANY, m.circle_chat_views_conversations_status_any(), false, null)}
      <DropdownContextMenu.Separator />
      {#each groups as group (group.phase)}
        {@render radio(group.phase, phaseLabel(group.phase), false, group.phase)}
        {#each group.statuses as status (status.id)}
          {#if status.id && status.label}
            {@render radio(status.id, status.label, true, null)}
          {/if}
        {/each}
      {/each}
    </DropdownContextMenu.RadioGroup>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
