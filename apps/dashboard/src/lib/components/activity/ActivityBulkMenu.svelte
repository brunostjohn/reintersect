<script lang="ts">
  import CheckCheck from "@lucide/svelte/icons/check-check";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    canMarkAllRead: boolean;
    onmarkallread: () => void;
    ondeleteallread: () => void;
  }

  const { canMarkAllRead, onmarkallread, ondeleteallread }: Props = $props();
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area class="flex" shouldOpen={() => false}>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          class="size-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
          aria-label={m.activity_more_actions()}
          data-activity-bulk-menu=""
        >
          <Ellipsis class="size-4" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.activity_more_actions()}
    dropdownAlign="end"
  >
    <DropdownContextMenu.Item disabled={!canMarkAllRead} onSelect={onmarkallread}>
      <CheckCheck class="mr-2 size-4" aria-hidden="true" />
      {m.activity_mark_all_read()}
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Item onSelect={ondeleteallread}>
      <Trash2 class="mr-2 size-4" aria-hidden="true" />
      {m.activity_delete_all_read()}
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
