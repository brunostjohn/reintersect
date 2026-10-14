<script lang="ts">
  import type { FilesGrouping } from "./filesGroups";
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ListTree from "@lucide/svelte/icons/list-tree";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { FILES_GROUPINGS } from "./filesGroups";

  interface Props {
    grouping: FilesGrouping;
    onselect: (grouping: FilesGrouping) => void;
  }

  const { grouping, onselect }: Props = $props();
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class="h-8 shrink-0 gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-muted-foreground hover:text-foreground [@media(pointer:coarse)]:h-9"
          data-files-grouping={grouping}
        >
          <ListTree class="size-3.5" aria-hidden="true" />
          <span class="sr-only">{m.circle_chat_views_files_grouping_label()}</span>
          {m.circle_chat_views_files_grouping({ grouping })}
          <ChevronDown class="size-3.5" aria-hidden="true" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.circle_chat_views_files_grouping_label()}
    dropdownAlign="start"
    dropdownSideOffset={6}
    dropdownClass="min-w-44"
  >
    <DropdownContextMenu.RadioGroup value={grouping}>
      {#each FILES_GROUPINGS as option (option)}
        <DropdownContextMenu.RadioItem
          value={option}
          class="gap-2"
          onSelect={() => onselect(option)}
        >
          {#snippet children({ checked })}
            <span class="min-w-0 flex-1"
              >{m.circle_chat_views_files_grouping({ grouping: option })}</span
            >
            <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
          {/snippet}
        </DropdownContextMenu.RadioItem>
      {/each}
    </DropdownContextMenu.RadioGroup>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
