<script lang="ts">
  import CheckCheck from "@lucide/svelte/icons/check-check";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu, mergeProps, Tooltip } from "@reintersect/ui";

  interface Props {
    canMarkAllRead: boolean;
    canDeleteAllRead: boolean;
    onmarkallread: () => void;
    ondeleteallread: () => void;
  }

  const { canMarkAllRead, canDeleteAllRead, onmarkallread, ondeleteallread }: Props = $props();

  let open = $state(false);
</script>

<DropdownContextMenu.Root bind:dropdownOpen={open}>
  <DropdownContextMenu.Area class="flex" shouldOpen={() => false}>
    <DropdownContextMenu.Button>
      {#snippet child({ props: menuProps })}
        <Tooltip.Root disabled={open}>
          <Tooltip.Trigger id={menuProps.id as string | undefined}>
            {#snippet child({ props: tipProps })}
              <Button
                {...mergeProps(tipProps, menuProps)}
                variant="ghost"
                size="icon"
                class="size-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
                aria-label={m.activity_more_actions()}
                data-activity-bulk-menu=""
              >
                <Ellipsis class="size-4" />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content>{m.activity_more_actions()}</Tooltip.Content>
        </Tooltip.Root>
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
    <DropdownContextMenu.Item
      disabled={!canDeleteAllRead}
      class="text-destructive"
      onSelect={ondeleteallread}
    >
      <Trash2 class="mr-2 size-4" aria-hidden="true" />
      {m.activity_delete_all_read()}
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
