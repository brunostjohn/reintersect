<script lang="ts">
  import { AlarmClock, ArchiveRestore, BellDot } from "@reintersect/ui/icons";
  import NotificationFilterToggle from "./NotificationFilterToggle.svelte";
  import type { Novu } from "@novu/js";
  import { useSession } from "$lib/hooks";

  const session = useSession();

  interface Props {
    snoozed?: boolean;
    archived?: boolean;
    unread?: boolean;
    novu: Novu;
  }

  let {
    snoozed = $bindable(false),
    archived = $bindable(false),
    unread = $bindable(false),
    novu,
  }: Props = $props();

  const anyFiltersApplied = $derived(snoozed || archived || unread);

  export const getAnyFiltersApplied = () => anyFiltersApplied;
</script>

<div class="flex w-full items-center gap-2">
  <NotificationFilterToggle
    icon={AlarmClock}
    label="Snoozed"
    queryKey={["novu", "notifications", "count", "snoozed", $session.data?.member?.id ?? ""]}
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
  />
  <NotificationFilterToggle
    icon={BellDot}
    label="Unread"
    bind:checked={unread}
    queryKey={["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""]}
    onChecked={() => {
      snoozed = false;
      archived = false;
    }}
    queryFn={async () => {
      const { data } = await novu.notifications.inboxService.count({
        filters: [
          {
            read: false,
          },
        ],
      });

      return data[0]?.count ?? 0;
    }}
  />
  <NotificationFilterToggle
    icon={ArchiveRestore}
    label="Archived"
    queryKey={["novu", "notifications", "count", "archived", $session.data?.member?.id ?? ""]}
    bind:checked={archived}
    onChecked={() => {
      snoozed = false;
      unread = false;
    }}
    queryFn={async () => {
      const { data } = await novu.notifications.inboxService.count({
        filters: [
          {
            archived: true,
          },
        ],
      });

      return data[0]?.count ?? 0;
    }}
  />
</div>
