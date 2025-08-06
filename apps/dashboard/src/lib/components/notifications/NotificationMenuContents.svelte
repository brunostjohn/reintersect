<script lang="ts">
  import { ContextMenu, Dropdown } from "@reintersect/ui";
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
    archived?: boolean;
    snoozed?: boolean;
    unread?: boolean;
  }

  const { variant, notification, novu, archived, snoozed, unread }: Props = $props();

  const queryClient = useQueryClient();
  const session = useSession();

  const notificationReadMutation = createMutation({
    mutationFn: async ({ id }: Notification) => await novu.notifications.inboxService.read(id),
    mutationKey: ["novu", "notifications", "read"],
    onMutate: async (newNotification) => {
      const oldData = queryClient.getQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread })
      );

      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        (oldData) => {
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
        }
      );

      const oldDataCount = queryClient.getQueryData<number>([
        "novu",
        "notifications",
        "count",
        "unread",
        $session.data?.member?.id ?? "",
      ]);

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""],
        (oldDataCount) => {
          return oldDataCount ? oldDataCount - 1 : 0;
        }
      );

      return {
        oldData,
        oldDataCount,
      };
    },
    onSuccess: (data, notification, { oldData }) => {
      queryClient.invalidateQueries({
        queryKey: novuQueryKey(session, { archived, snoozed, unread }),
      });

      queryClient.invalidateQueries({
        queryKey: ["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""],
      });
    },
    onError: (error, notification, { oldData, oldDataCount }) => {
      toast.error("Failed to mark as read");
      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        oldData
      );

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""],
        oldDataCount
      );
    },
  });

  const notificationUnreadMutation = createMutation({
    mutationFn: async ({ id }: Notification) => await novu.notifications.inboxService.unread(id),
    mutationKey: ["novu", "notifications", "unread"],
    onMutate: async (newNotification) => {
      const oldData = queryClient.getQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread })
      );

      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        (oldData) => {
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
        }
      );

      const oldDataCount = queryClient.getQueryData<number>([
        "novu",
        "notifications",
        "count",
        "unread",
        $session.data?.member?.id ?? "",
      ]);

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""],
        (oldDataCount) => {
          return oldDataCount ? oldDataCount + 1 : 1;
        }
      );

      return {
        oldData,
        oldDataCount,
      };
    },
    onSuccess: (data, notification, { oldData }) => {
      queryClient.invalidateQueries({
        queryKey: novuQueryKey(session, { archived, snoozed, unread }),
      });

      queryClient.invalidateQueries({
        queryKey: ["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""],
      });
    },
    onError: (error, notification, { oldData, oldDataCount }) => {
      toast.error("Failed to mark as unread");
      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        oldData
      );

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""],
        oldDataCount
      );
    },
  });

  const notificationArchiveMutation = createMutation({
    mutationFn: async ({ id }: Notification) => await novu.notifications.inboxService.archive(id),
    mutationKey: ["novu", "notifications", "archive"],
    onMutate: async (newNotification) => {
      const oldData = queryClient.getQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread })
      );

      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        (oldData) => {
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
        }
      );

      const oldDataCount = queryClient.getQueryData<number>([
        "novu",
        "notifications",
        "count",
        "archived",
        $session.data?.member?.id ?? "",
      ]);

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "archived", $session.data?.member?.id ?? ""],
        (oldDataCount) => {
          return oldDataCount ? oldDataCount + 1 : 1;
        }
      );

      const oldDataUnreadCount = queryClient.getQueryData<number>([
        "novu",
        "notifications",
        "count",
        "unread",
        $session.data?.member?.id ?? "",
      ]);

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""],
        (oldDataUnreadCount) => {
          return oldDataUnreadCount ? oldDataUnreadCount - 1 : 0;
        }
      );

      return {
        oldData,
        oldDataCount,
        oldDataUnreadCount,
      };
    },
    onSuccess: (data, notification, { oldData }) => {
      queryClient.invalidateQueries({
        queryKey: novuQueryKey(session, { archived, snoozed, unread }),
      });

      queryClient.invalidateQueries({
        queryKey: ["novu", "notifications", "count", "archived", $session.data?.member?.id ?? ""],
      });

      queryClient.invalidateQueries({
        queryKey: ["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""],
      });
    },
    onError: (error, notification, { oldData, oldDataCount, oldDataUnreadCount }) => {
      toast.error("Failed to archive");
      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        oldData
      );

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "archived", $session.data?.member?.id ?? ""],
        oldDataCount
      );

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""],
        oldDataUnreadCount
      );
    },
  });

  const notificationUnarchiveMutation = createMutation({
    mutationFn: async ({ id }: Notification) => await novu.notifications.inboxService.unarchive(id),
    mutationKey: ["novu", "notifications", "unarchive"],
    onMutate: async (newNotification) => {
      const oldData = queryClient.getQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread })
      );

      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        (oldData) => {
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
        }
      );

      const oldDataCount = queryClient.getQueryData<number>([
        "novu",
        "notifications",
        "count",
        "archived",
        $session.data?.member?.id ?? "",
      ]);

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "archived", $session.data?.member?.id ?? ""],
        (oldDataCount) => {
          return oldDataCount ? oldDataCount - 1 : 0;
        }
      );

      return {
        oldData,
        oldDataCount,
      };
    },
    onSuccess: (data, notification, { oldData }) => {
      queryClient.invalidateQueries({
        queryKey: novuQueryKey(session, { archived, snoozed, unread }),
      });

      queryClient.invalidateQueries({
        queryKey: ["novu", "notifications", "count", "archived", $session.data?.member?.id ?? ""],
      });
    },
    onError: (error, notification, { oldData, oldDataCount }) => {
      toast.error("Failed to unarchive");
      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        oldData
      );

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "archived", $session.data?.member?.id ?? ""],
        oldDataCount
      );
    },
  });

  const notificationSnoozeMutation = createMutation({
    mutationFn: async ({
      notification: { id },
      snoozeUntil,
    }: {
      notification: Notification;
      snoozeUntil: Date;
    }) => await novu.notifications.inboxService.snooze(id, snoozeUntil.toISOString()),
    mutationKey: ["novu", "notifications", "snooze"],
    onMutate: async ({ notification: { id }, snoozeUntil }) => {
      const oldData = queryClient.getQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread })
      );

      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        (oldData) => {
          if (!oldData) return oldData;

          return {
            ...oldData,
            pages: oldData.pages.map((page) => {
              return {
                ...page,
                notifications: page.notifications.map((notification) =>
                  notification.id === id
                    ? { ...notification, snoozeUntil, isSnoozed: true }
                    : notification
                ),
              };
            }),
          };
        }
      );

      const oldDataCount = queryClient.getQueryData<number>([
        "novu",
        "notifications",
        "count",
        "snoozed",
        $session.data?.member?.id ?? "",
      ]);

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "snoozed", $session.data?.member?.id ?? ""],
        (oldDataCount) => {
          return oldDataCount ? oldDataCount + 1 : 1;
        }
      );

      return {
        oldData,
        oldDataCount,
      };
    },
    onSuccess: (data, { notification, snoozeUntil }, { oldData }) => {
      queryClient.invalidateQueries({
        queryKey: novuQueryKey(session, { archived, snoozed, unread }),
      });

      queryClient.invalidateQueries({
        queryKey: ["novu", "notifications", "count", "snoozed", $session.data?.member?.id ?? ""],
      });
    },
    onError: (error, { notification, snoozeUntil }, { oldData, oldDataCount }) => {
      toast.error("Failed to snooze");
      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        oldData
      );

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "snoozed", $session.data?.member?.id ?? ""],
        oldDataCount
      );
    },
  });

  const notificationUnsnoozeMutation = createMutation({
    mutationFn: async ({ id }: Notification) => await novu.notifications.inboxService.unsnooze(id),
    mutationKey: ["novu", "notifications", "unsnooze"],
    onMutate: async (newNotification) => {
      const oldData = queryClient.getQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread })
      );

      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        (oldData) => {
          if (!oldData) return oldData;

          return {
            ...oldData,
            pages: oldData.pages.map((page) => {
              return {
                ...page,
                notifications: page.notifications.map((notification) =>
                  notification.id === newNotification.id
                    ? { ...notification, snoozeUntil: null, isSnoozed: false }
                    : notification
                ),
              };
            }),
          };
        }
      );

      const oldDataCount = queryClient.getQueryData<number>([
        "novu",
        "notifications",
        "count",
        "snoozed",
        $session.data?.member?.id ?? "",
      ]);

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "snoozed", $session.data?.member?.id ?? ""],
        (oldDataCount) => {
          return oldDataCount ? oldDataCount - 1 : 0;
        }
      );

      return {
        oldData,
        oldDataCount,
      };
    },
    onSuccess: (data, notification, { oldData }) => {
      queryClient.invalidateQueries({
        queryKey: novuQueryKey(session, { archived, snoozed, unread }),
      });

      queryClient.invalidateQueries({
        queryKey: ["novu", "notifications", "count", "snoozed", $session.data?.member?.id ?? ""],
      });
    },
    onError: (error, notification, { oldData, oldDataCount }) => {
      toast.error("Failed to unsnooze");
      queryClient.setQueryData<InfiniteNotifications>(
        novuQueryKey(session, { archived, snoozed, unread }),
        oldData
      );

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "snoozed", $session.data?.member?.id ?? ""],
        oldDataCount
      );
    },
  });
</script>

{#if notification.isRead && !notification.isArchived && !notification.isSnoozed}
  {@render item(
    variant,
    () => $notificationUnreadMutation.mutate(notification),
    BellDot,
    "Mark as unread"
  )}
{:else if !notification.isSnoozed && !notification.isArchived}
  {@render item(
    variant,
    () => $notificationReadMutation.mutate(notification),
    BellMinus,
    "Mark as read"
  )}
{/if}

{#if !notification.isSnoozed && !notification.isArchived}
  <RemindMeLaterMenu
    {variant}
    onPick={(snoozeUntil) => $notificationSnoozeMutation.mutate({ notification, snoozeUntil })}
  />
{:else if notification.isSnoozed}
  {@render item(
    variant,
    () => $notificationUnsnoozeMutation.mutate(notification),
    AlarmClock,
    "Unsnooze"
  )}
{/if}

{#if notification.isArchived}
  {@render item(
    variant,
    () => $notificationUnarchiveMutation.mutate(notification),
    ArchiveRestore,
    "Unarchive"
  )}
{:else if !notification.isSnoozed}
  {@render item(
    variant,
    () => $notificationArchiveMutation.mutate(notification),
    Archive,
    "Archive"
  )}
{/if}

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
