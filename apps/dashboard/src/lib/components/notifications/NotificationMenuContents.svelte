<script lang="ts">
  import { ContextMenu } from "@reintersect/ui";
  import {
    AlarmClock,
    Archive,
    ArchiveRestore,
    BellDot,
    BellMinus,
    Calendar,
  } from "@reintersect/ui/icons";
  import type { Notification } from "./NotificationsList.svelte";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { novuQueryKey, type InfiniteNotifications } from "./novuQuery.svelte";
  import { useSession } from "$lib/hooks";
  import { toast } from "svelte-sonner";
  import type { Novu } from "@novu/js";
  import RemindMeLaterMenu from "./RemindMeLaterMenu.svelte";

  interface Props {
    variant: "dropdown" | "context-menu";
    notification: Notification;
    novu: Novu;
  }

  const { variant, notification, novu }: Props = $props();

  const queryClient = useQueryClient();
  const session = useSession();

  const notificationReadMutation = createMutation({
    mutationFn: async ({ id }: Notification) => await novu.notifications.inboxService.read(id),
    mutationKey: ["novu", "notifications", "read"],
    onMutate: async (newNotification) => {
      const oldData = queryClient.getQueryData<InfiniteNotifications>(novuQueryKey(session));

      queryClient.setQueryData<InfiniteNotifications>(novuQueryKey(session), (oldData) => {
        if (!oldData) return oldData;

        return {
          ...oldData,
          pages: oldData.pages.map((page) => {
            return {
              ...page,
              notifications: page.notifications.map((notification) =>
                notification.id === newNotification.id
                  ? { ...notification, isRead: true }
                  : notification
              ),
            };
          }),
        };
      });

      return {
        oldData,
      };
    },
    onSuccess: (data, notification, { oldData }) => {
      queryClient.invalidateQueries({
        queryKey: novuQueryKey(session),
      });
    },
    onError: (error, notification, { oldData }) => {
      toast.error("Failed to mark as read");
      queryClient.setQueryData<InfiniteNotifications>(novuQueryKey(session), oldData);
    },
  });

  const notificationUnreadMutation = createMutation({
    mutationFn: async ({ id }: Notification) => await novu.notifications.inboxService.unread(id),
    mutationKey: ["novu", "notifications", "unread"],
    onMutate: async (newNotification) => {
      const oldData = queryClient.getQueryData<InfiniteNotifications>(novuQueryKey(session));

      queryClient.setQueryData<InfiniteNotifications>(novuQueryKey(session), (oldData) => {
        if (!oldData) return oldData;

        return {
          ...oldData,
          pages: oldData.pages.map((page) => {
            return {
              ...page,
              notifications: page.notifications.map((notification) =>
                notification.id === newNotification.id
                  ? { ...notification, isRead: false }
                  : notification
              ),
            };
          }),
        };
      });

      return {
        oldData,
      };
    },
    onSuccess: (data, notification, { oldData }) => {
      queryClient.invalidateQueries({
        queryKey: novuQueryKey(session),
      });
    },
    onError: (error, notification, { oldData }) => {
      toast.error("Failed to mark as unread");
      queryClient.setQueryData<InfiniteNotifications>(novuQueryKey(session), oldData);
    },
  });

  const notificationArchiveMutation = createMutation({
    mutationFn: async ({ id }: Notification) => await novu.notifications.inboxService.archive(id),
    mutationKey: ["novu", "notifications", "archive"],
    onMutate: async (newNotification) => {
      const oldData = queryClient.getQueryData<InfiniteNotifications>(novuQueryKey(session));

      queryClient.setQueryData<InfiniteNotifications>(novuQueryKey(session), (oldData) => {
        if (!oldData) return oldData;

        return {
          ...oldData,
          pages: oldData.pages.map((page) => {
            return {
              ...page,
              notifications: page.notifications.map((notification) =>
                notification.id === newNotification.id
                  ? { ...notification, isArchived: true }
                  : notification
              ),
            };
          }),
        };
      });

      return {
        oldData,
      };
    },
    onSuccess: (data, notification, { oldData }) => {
      queryClient.invalidateQueries({
        queryKey: novuQueryKey(session),
      });
    },
    onError: (error, notification, { oldData }) => {
      toast.error("Failed to archive");
      queryClient.setQueryData<InfiniteNotifications>(novuQueryKey(session), oldData);
    },
  });

  const notificationUnarchiveMutation = createMutation({
    mutationFn: async ({ id }: Notification) => await novu.notifications.inboxService.unarchive(id),
    mutationKey: ["novu", "notifications", "unarchive"],
    onMutate: async (newNotification) => {
      const oldData = queryClient.getQueryData<InfiniteNotifications>(novuQueryKey(session));

      queryClient.setQueryData<InfiniteNotifications>(novuQueryKey(session), (oldData) => {
        if (!oldData) return oldData;

        return {
          ...oldData,
          pages: oldData.pages.map((page) => {
            return {
              ...page,
              notifications: page.notifications.map((notification) =>
                notification.id === newNotification.id
                  ? { ...notification, isArchived: false }
                  : notification
              ),
            };
          }),
        };
      });

      return {
        oldData,
      };
    },
    onSuccess: (data, notification, { oldData }) => {
      queryClient.invalidateQueries({
        queryKey: novuQueryKey(session),
      });
    },
    onError: (error, notification, { oldData }) => {
      toast.error("Failed to unarchive");
      queryClient.setQueryData<InfiniteNotifications>(novuQueryKey(session), oldData);
    },
  });
</script>

{#snippet dropdown()}{/snippet}

{#snippet contextMenu()}
  {#if notification.isRead}
    <ContextMenu.Item onclick={() => $notificationUnreadMutation.mutate(notification)}>
      <BellDot class="mr-4 size-4" />
      Mark as unread
    </ContextMenu.Item>
  {:else}
    <ContextMenu.Item onclick={() => $notificationReadMutation.mutate(notification)}>
      <BellMinus class="mr-4 size-4" />
      Mark as read
    </ContextMenu.Item>
  {/if}

  {#if notification.isArchived}
    <ContextMenu.Item onclick={() => $notificationUnarchiveMutation.mutate(notification)}>
      <ArchiveRestore class="mr-4 size-4" />
      Unarchive
    </ContextMenu.Item>
  {:else}
    <ContextMenu.Item onclick={() => $notificationArchiveMutation.mutate(notification)}>
      <Archive class="mr-4 size-4" />
      Archive
    </ContextMenu.Item>
  {/if}

  <RemindMeLaterMenu />
{/snippet}

{#if variant === "dropdown"}
  {@render dropdown()}
{:else}
  {@render contextMenu()}
{/if}
