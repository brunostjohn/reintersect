<script lang="ts">
  import type { StatusChip } from "$lib/components/circleChat/types";
  import type { StatusMenuOption } from "./correctionOptions";
  import CheckIcon from "@lucide/svelte/icons/check";
  import { cn, DropdownContextMenu } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import StatusIcon from "$lib/components/circleChat/settings/StatusIcon.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { statusMenuGroups, statusMenuValue } from "./correctionOptions";

  interface Props {
    teamId: string;
    status: StatusChip;
    hasDecision: boolean;
    onselect: (option: StatusMenuOption) => void;
  }

  const { teamId, status, hasDecision, onselect }: Props = $props();

  const statuses = useZeroQuery(() => queries.circleChat.statuses({ teamId }), { ttl: "1m" });

  const groups = $derived(statusMenuGroups({ statuses: statuses.current ?? [], hasDecision }));
  const value = $derived(statusMenuValue(status));

  const select = (option: StatusMenuOption) => {
    if (option.key !== value) onselect(option);
  };
</script>

<DropdownContextMenu.RadioGroup {value}>
  {#each groups as group (group.phase)}
    {#each group.options as option (option.key)}
      {@const label = option.label ?? phaseLabel(option.phase)}
      <DropdownContextMenu.RadioItem
        value={option.key}
        aria-label={label}
        class="gap-2"
        onSelect={() => select(option)}
      >
        {#snippet children({ checked })}
          <StatusIcon
            phase={option.phase}
            icon={option.icon}
            class={cn("size-3.5", option.circleStatusId !== null && "ml-[22px]")}
          />
          <span class="min-w-0 flex-1 truncate" title={label} data-status-option={option.key}>
            {label}
          </span>
          <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
        {/snippet}
      </DropdownContextMenu.RadioItem>
    {/each}
  {/each}
</DropdownContextMenu.RadioGroup>
