<script lang="ts">
  import { ContextMenu, Dropdown } from "@reintersect/ui";
  import { Archive, ArchiveRestore, BellDot, BellMinus } from "@reintersect/ui/icons";
  import type { QueryResultType } from "@rocicorp/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  // import RemindMeLaterMenu from "./RemindMeLaterMenu.svelte";
  import { useZero } from "$lib/components/zero";
  import { mutators } from "@/zero";

  interface Props {
    variant: "dropdown" | "context-menu";
    notification: NonNullable<QueryResultType<typeof queries.notifications>>[number];
  }

  const z = useZero();

  const { variant, notification }: Props = $props();
</script>

{#if notification.isRead && !notification.isArchived && !notification.isSnoozed}
  {@render item(
    variant,
    () => {
      z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: false }));
    },
    BellDot,
    "Mark as unread"
  )}
{:else if !notification.isSnoozed && !notification.isArchived}
  {@render item(
    variant,
    () => {
      z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: true }));
    },
    BellMinus,
    "Mark as read"
  )}
{/if}

<!-- {#if !notification.isSnoozed && !notification.isArchived}
  <RemindMeLaterMenu {variant} onPick={(snoozeUntil) => {}} />
{:else if notification.isSnoozed}
  {@render item(variant, () => {}, AlarmClock, "Unsnooze")}
{/if} -->

{#if notification.isArchived}
  {@render item(
    variant,
    () => {
      z.mutate(
        mutators.notifications.changeArchivedStatus({
          id: notification.id,
          isArchived: false,
        })
      );
    },
    ArchiveRestore,
    "Unarchive"
  )}
{:else if !notification.isSnoozed}
  {@render item(
    variant,
    () => {
      z.mutate(
        mutators.notifications.changeArchivedStatus({
          id: notification.id,
          isArchived: true,
        })
      );
    },
    Archive,
    "Archive"
  )}
{/if}

<!-- eslint-disable-next-line @typescript-eslint/no-explicit-any -->
{#snippet item(variant: "dropdown" | "context-menu", onclick: () => void, Icon: any, label: string)}
  {#if variant === "dropdown"}
    <Dropdown.Item {onclick}>
      <Icon class="mr-4 size-4" />
      {label}
    </Dropdown.Item>
  {:else}
    <ContextMenu.Item {onclick}>
      <Icon class="mr-4 size-4" />
      {label}
    </ContextMenu.Item>
  {/if}
{/snippet}
