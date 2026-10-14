<script lang="ts">
  import type { SettingsFilterGroup } from "./types";
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ListFilter from "@lucide/svelte/icons/list-filter";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    label: string;
    menuLabel: string;
    active: boolean;
    groups: ReadonlyArray<SettingsFilterGroup>;
  }

  const { label, menuLabel, active, groups }: Props = $props();
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          aria-label={m.common_a11y_filter_trigger({ filter: label })}
          class={cn(
            "h-8 shrink-0 gap-1.5 rounded-md border border-border/70 px-2.5 text-[13px] font-medium hover:border-border [@media(pointer:coarse)]:h-9",
            active ? "bg-muted text-foreground" : "text-foreground/80",
          )}
        >
          <ListFilter class="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span class="max-w-[10rem] truncate">{label}</span>
          <ChevronDown class="size-3.5 text-muted-foreground" aria-hidden="true" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={menuLabel}
    dropdownAlign="end"
    dropdownSideOffset={6}
    dropdownClass="min-w-52"
  >
    {#each groups as group, index (group.id)}
      {#if index > 0}
        <DropdownContextMenu.Separator />
      {/if}
      <DropdownContextMenu.Group>
        {#if group.heading}
          <DropdownContextMenu.GroupHeading
            class="px-2 py-1.5 text-[11px] font-medium text-muted-foreground"
          >
            {group.heading}
          </DropdownContextMenu.GroupHeading>
        {/if}
        <DropdownContextMenu.RadioGroup value={group.value}>
          {#each group.options as option (option.value)}
            <DropdownContextMenu.RadioItem
              value={option.value}
              class="gap-2"
              onSelect={option.onselect}
            >
              {#snippet children({ checked })}
                <span class="min-w-0 flex-1">{option.label}</span>
                {#if option.count}
                  <span class="text-muted-foreground tabular-nums">{option.count}</span>
                {/if}
                <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
              {/snippet}
            </DropdownContextMenu.RadioItem>
          {/each}
        </DropdownContextMenu.RadioGroup>
      </DropdownContextMenu.Group>
    {/each}
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
