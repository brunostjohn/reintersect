<script lang="ts">
  import type { Notification } from "./NotificationsList.svelte";
  import type { Novu } from "@novu/js";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { novuQueryKey, type InfiniteNotifications } from "./novuQuery.svelte";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";
  import { workflowIdToIconMap } from "./NotificationItem.svelte";
  import { cn } from "@reintersect/ui/utils";
  import { Bell } from "@reintersect/ui/icons";
  import { Debounced } from "runed";
  import { DASHBOARD_URL } from "$lib/constants";
  import { createEventDispatcher } from "svelte";

  const dispatch = createEventDispatcher();

  interface Props {
    notification: Notification;
    novu: Novu;
  }

  const { notification, novu }: Props = $props();

  const queryClient = useQueryClient();
  const session = useSession();

  const notificationReadMutation = createMutation(
    reactiveQueryArgs(() => ({
      mutationFn: async ({ id }: Notification) => await novu.notifications.inboxService.read(id),
      mutationKey: ["novu", "notifications", "read"],
      onMutate: async (newNotification) => {
        const oldData = queryClient.getQueryData<InfiniteNotifications>(
          novuQueryKey(session, { archived: false, snoozed: false, unread: true })
        );

        queryClient.setQueryData<InfiniteNotifications>(
          novuQueryKey(session, { archived: false, snoozed: false, unread: true }),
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

        const oldDataAll = queryClient.getQueryData<InfiniteNotifications>(
          novuQueryKey(session, { archived: false, snoozed: false, unread: false })
        );

        queryClient.setQueryData<InfiniteNotifications>(
          novuQueryKey(session, { archived: false, snoozed: false, unread: false }),
          (oldData) => {
            if (!oldData) return oldData;

            return {
              ...oldData,

              notifications: oldData.pages.map((page) => {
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
          oldDataAll,
        };
      },
      onSuccess: (data, notification, { oldData, oldDataCount, oldDataAll }) => {
        queryClient.invalidateQueries({
          queryKey: novuQueryKey(session, { archived: false, snoozed: false, unread: true }),
        });

        queryClient.invalidateQueries({
          queryKey: novuQueryKey(session, { archived: false, snoozed: false, unread: false }),
        });

        queryClient.invalidateQueries({
          queryKey: ["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""],
        });
      },
      onError: (error, notification, { oldData, oldDataCount, oldDataAll }) => {
        queryClient.setQueryData<InfiniteNotifications>(
          novuQueryKey(session, { archived: false, snoozed: false, unread: true }),
          oldData
        );

        queryClient.setQueryData<InfiniteNotifications>(
          novuQueryKey(session, { archived: false, snoozed: false, unread: false }),
          oldDataAll
        );

        queryClient.setQueryData<number>(
          ["novu", "notifications", "count", "unread", $session.data?.member?.id ?? ""],
          oldDataCount
        );
      },
    }))
  );

  const Icon = $derived(workflowIdToIconMap[notification.workflow?.identifier ?? ""]);

  let toastParent = $state<HTMLDivElement>();

  const getToastParent = () => {
    return toastParent?.parentElement;
  };

  const isParentSwiping = () => {
    const parent = getToastParent();

    return parent?.dataset.swiping === "true";
  };

  let swiping = $state(false);

  const isParentSwipingRef = new Debounced(() => swiping, 20);
</script>

{#snippet contents()}
  <div
    class="toast bg-background text-foreground border-border group flex w-fit max-w-screen-lg items-center gap-3 rounded-xl border p-4 align-middle shadow-lg"
  >
    <div class="relative size-12">
      {#if notification.avatar}
        <!-- svelte-ignore a11y_missing_attribute -->
        <img
          src={notification.avatar}
          class="size-12 min-h-12 min-w-12 rounded-full bg-opacity-100"
        />

        {#if Icon}
          <div
            class={cn(
              "bg-muted absolute -bottom-1 -right-1 flex size-6 items-center justify-center overflow-hidden rounded-full border border-white/10 p-1.5 backdrop-blur-md backdrop-saturate-150",
              {
                "bg-opacity-20": !(
                  notification.isRead &&
                  !notification.isArchived &&
                  !notification.isSnoozed
                ),
              }
            )}
          >
            <Icon />
          </div>
        {/if}
      {:else}
        <div class="bg-muted flex size-12 items-center justify-center rounded-full">
          {#if Icon}
            <Icon class="size-6" />
          {:else}
            <Bell class="size-6" />
          {/if}
        </div>
      {/if}
    </div>
    <div>
      <div class="flex items-center gap-1 align-middle">
        <p class="mb-1 text-lg font-semibold leading-tight">{notification.subject}</p>
      </div>
      <div class="flex items-center gap-2 align-middle">
        <p class="text-muted-foreground max-w-screen-md text-sm">
          {notification.body}
        </p>
      </div>
    </div>
  </div>
{/snippet}

<div
  data-notification-toast
  class="flex w-[100vw] items-center justify-center"
  bind:this={toastParent}
>
  {#if notification.redirect}
    <a
      class="contents"
      href={notification.redirect?.url.replace(DASHBOARD_URL, "")}
      onclick={(e) => {
        if (isParentSwipingRef.current) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }

        if (!isParentSwipingRef.current) {
          $notificationReadMutation.mutate(notification);
          dispatch("closeToast");
        }
      }}
      onmousedown={() => {
        swiping = isParentSwiping();
      }}
      onmouseup={() => {
        swiping = isParentSwiping();
      }}
    >
      {@render contents()}
    </a>
  {:else}
    {@render contents()}
  {/if}
</div>

<style>
  :global(:where([data-sonner-toaster]:has([data-notification-toast]))) {
    width: 100vw;
  }

  :global(:where([data-sonner-toaster]:has([data-notification-toast])) li:first-child) {
    background-color: transparent !important;
  }
</style>
