<script lang="ts">
  import type { ConversationsDisplay } from "./conversationsFilters";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Rows3 from "@lucide/svelte/icons/rows-3";
  import SquareKanban from "@lucide/svelte/icons/square-kanban";
  import Table2 from "@lucide/svelte/icons/table-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    display: ConversationsDisplay;
    onchange: (display: ConversationsDisplay) => void;
  }

  const { display, onchange }: Props = $props();

  const options = ["list", "table", "board"] as const;
  const icons = { list: Rows3, table: Table2, board: SquareKanban };
  const Icon = $derived(icons[display]);
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class="h-8 shrink-0 gap-2 rounded-md px-2 text-muted-foreground"
          aria-label={m.circle_chat_views_conversations_display()}
          data-conversations-display=""
        >
          <Icon class="size-4" />
          <ChevronDown class="size-3" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.circle_chat_views_conversations_display()}
    dropdownAlign="end"
    dropdownSideOffset={6}
  >
    <DropdownContextMenu.RadioGroup value={display}>
      {#each options as option (option)}
        {@const OptionIcon = icons[option]}
        <DropdownContextMenu.RadioItem
          class="gap-2"
          value={option}
          onSelect={() => onchange(option)}
        >
          {#snippet children({ checked })}
            <OptionIcon class="size-4" />
            <span class="flex-1"
              >{m.circle_chat_views_conversations_display_option({ display: option })}</span
            >
            <Check class={cn("size-4", !checked && "text-transparent")} />
          {/snippet}
        </DropdownContextMenu.RadioItem>
      {/each}
    </DropdownContextMenu.RadioGroup>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
