<script lang="ts">
  import ArchiveRestore from "@lucide/svelte/icons/archive-restore";
  import BellDot from "@lucide/svelte/icons/bell-dot";
  import NotificationFilterToggle from "$lib/components/notifications/NotificationFilterToggle.svelte";

  interface Props {
    snoozed?: boolean;
    archived?: boolean;
    unread?: boolean;
  }

  let {
    snoozed = $bindable(false),
    archived = $bindable(false),
    unread = $bindable(false),
  }: Props = $props();

  const anyFiltersApplied = $derived(snoozed || archived || unread);

  export const getAnyFiltersApplied = () => anyFiltersApplied;
</script>

<div class="flex w-full items-center gap-2">
  <!-- <NotificationFilterToggle
    icon={AlarmClock}
    label="Snoozed"
    options={{ isSnoozed: true }}
    bind:checked={snoozed}
    onChecked={() => {
      archived = false;
      unread = false;
    }}
    queryFn={async () => {
      const { data } = await novu.notifications.inboxService.count({
        filters: [
          {
            snoozed: true,
          },
        ],
      });

      return data[0]?.count ?? 0;
    }}
  /> -->
  <NotificationFilterToggle
    icon={BellDot}
    label="Unread"
    options={{ isRead: false }}
    bind:checked={unread}
    onChecked={() => {
      snoozed = false;
      archived = false;
    }}
    queryFn={(res) => {
      const found = res.filter((notification) => !notification.isRead).length;

      if (found >= 100) {
        return "99+";
      }

      return String(found);
    }}
  />
  <NotificationFilterToggle
    icon={ArchiveRestore}
    label="Archived"
    options={{ isArchived: true }}
    bind:checked={archived}
    onChecked={() => {
      snoozed = false;
      unread = false;
    }}
    queryFn={(res) => {
      const found = res.filter((notification) => notification.isArchived).length;

      if (found >= 100) {
        return "99+";
      }

      return String(found);
    }}
  />
</div>
