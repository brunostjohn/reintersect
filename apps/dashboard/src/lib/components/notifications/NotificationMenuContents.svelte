<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  // import RemindMeLaterMenu from "./RemindMeLaterMenu.svelte";
  import type { NotificationFilterState } from "$lib/components/notifications/notificationFilters";
  import Archive from "@lucide/svelte/icons/archive";
  import ArchiveRestore from "@lucide/svelte/icons/archive-restore";
  import BellDot from "@lucide/svelte/icons/bell-dot";
  import BellMinus from "@lucide/svelte/icons/bell-minus";
  import { m } from "@reintersect/copy/messages";
  import { ContextMenu, Dropdown } from "@reintersect/ui";
  import { mutators, type queries } from "@reintersect/zero";
  import { notificationTouchesWork } from "$lib/components/notifications/notificationFilters";
  import { useZero } from "$lib/components/zero";
  import { closeBrowserNotificationsByIds } from "$lib/pushNotifications";

  interface Props {
    variant: "dropdown" | "context-menu";
    notification: NonNullable<QueryResultType<typeof queries.notifications.byId>>;
    onStatusChange?: (next: NotificationFilterState) => void;
  }

  const z = useZero();

  const { variant, notification, onStatusChange }: Props = $props();

  const touchesWork = $derived(notificationTouchesWork(notification.relevance));

  const markRead = () => {
    z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: true }));
    void closeBrowserNotificationsByIds([notification.id]);
    onStatusChange?.({
      id: notification.id,
      isRead: true,
      isArchived: notification.isArchived,
      touchesWork,
    });
  };

  const markUnread = () => {
    z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: false }));
    onStatusChange?.({
      id: notification.id,
      isRead: false,
      isArchived: notification.isArchived,
      touchesWork,
    });
  };

  const archive = () => {
    z.mutate(
      mutators.notifications.changeArchivedStatus({
        id: notification.id,
        isArchived: true,
      }),
    );
    void closeBrowserNotificationsByIds([notification.id]);
    onStatusChange?.({
      id: notification.id,
      isRead: notification.isRead,
      isArchived: true,
      touchesWork,
    });
  };

  const unarchive = () => {
    z.mutate(
      mutators.notifications.changeArchivedStatus({
        id: notification.id,
        isArchived: false,
      }),
    );
    onStatusChange?.({
      id: notification.id,
      isRead: notification.isRead,
      isArchived: false,
      touchesWork,
    });
  };
</script>

{#if notification.isRead && !notification.isArchived && !notification.isSnoozed}
  {@render item(
    variant,
    markUnread,
    BellDot,
    m.common_actions_mark_as_unread()
  )}
{:else if !(notification.isSnoozed || notification.isArchived)}
  {@render item(
    variant,
    markRead,
    BellMinus,
    m.common_actions_mark_as_read()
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
    unarchive,
    ArchiveRestore,
    "Unarchive"
  )}
{:else if !notification.isSnoozed}
  {@render item(
    variant,
    archive,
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
