<script lang="ts" module>
  import { Bell, Icon, MessageCircle, MessageCircleReply } from "@reintersect/ui/icons";

  export const workflowIdToIconMap = {
    "new-circle-post": MessageCircle,
    "new-post-reply": MessageCircleReply,
  } as Record<string, any>;

  export type WorkflowId = keyof typeof workflowIdToIconMap;
</script>

<script lang="ts">
  import { Button, cn, Dropdown, ContextMenu, mergeProps } from "@reintersect/ui";
  import type { Notification } from "./NotificationsList.svelte";
  import { Ellipsis } from "@reintersect/ui/icons";
  import NotificationMenuContents from "./NotificationMenuContents.svelte";
  import type { Novu } from "@novu/js";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { novuQueryKey, type InfiniteNotifications } from "./novuQuery.svelte";
  import { useSession } from "$lib/hooks";
  import { DASHBOARD_URL } from "$lib/constants";

  interface Props {
    notification: Notification;
    novu: Novu;
    archived?: boolean;
    snoozed?: boolean;
    unread?: boolean;
  }

  const { notification, novu, archived, snoozed, unread }: Props = $props();

  const isReplyNotification = $derived(notification.data?.workflow === "new-post-reply");
  const replyNotificationAuthors = $derived(
    (notification.data?.replyAuthor ?? []) as { firstName: string; avatar: string; id: string }[]
  );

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
</script>

{#snippet contents()}
  <ContextMenu.Root>
    <ContextMenu.Trigger>
      {#snippet child({ props })}
        <div
          {...props}
          class={cn("flex items-center gap-3 align-middle", {
            "opacity-50":
              notification.isRead && !notification.isArchived && !notification.isSnoozed,
          })}
        >
          <div class="relative">
            {#if notification.avatar || (isReplyNotification && replyNotificationAuthors.length === 1)}
              <!-- svelte-ignore a11y_missing_attribute -->
              <img
                src={notification.avatar ?? replyNotificationAuthors[0].avatar}
                class="size-12 min-h-12 min-w-12 rounded-full bg-opacity-100"
              />
              {@const Icon = workflowIdToIconMap[notification.workflow?.identifier ?? ""]}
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
            {:else if isReplyNotification && replyNotificationAuthors.length > 1}
              <div
                class="relative grid aspect-square h-12 min-h-12 w-12 min-w-12 grid-cols-2 grid-rows-2"
              >
                {#each replyNotificationAuthors
                  .slice(0, 3)
                  .filter(({ id }) => id)
                  .filter(({ avatar }) => avatar) as author, index (author.id)}
                  <!-- svelte-ignore a11y_missing_attribute -->
                  <img
                    src={author.avatar}
                    class="col-span-1 row-span-1 bg-opacity-100"
                    class:rounded-tl-md={index === 0}
                    class:rounded-bl-md={index === 2}
                    class:rounded-tr-md={index === 1}
                  />
                {/each}
                {#if replyNotificationAuthors.length === 3 || replyNotificationAuthors.length === 2}
                  <div
                    class="bg-muted row-span-1 flex items-center justify-center text-center"
                    class:col-span-2={replyNotificationAuthors.length === 2}
                    class:col-span-1={replyNotificationAuthors.length === 3}
                    class:aspect-square={replyNotificationAuthors.length === 3}
                    class:rounded-br-md={replyNotificationAuthors.length === 3}
                    class:rounded-b-md={replyNotificationAuthors.length === 2}
                  >
                    <p class="mt-[0px] text-[0.5rem]">
                      <MessageCircleReply class="size-3" />
                    </p>
                  </div>
                {/if}
                {#if replyNotificationAuthors.length > 3}
                  <div
                    class="bg-muted col-span-1 row-span-1 flex aspect-square items-center justify-center rounded-br-md text-center"
                  >
                    <p class="mt-[1px] text-[0.5rem]">
                      +{replyNotificationAuthors.length - 3}
                    </p>
                  </div>
                {/if}
              </div>
            {:else}
              {@const Icon = workflowIdToIconMap[notification.workflow?.identifier ?? ""]}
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
              <p class="text-lg font-semibold">{notification.subject}</p>
            </div>
            <div class="flex items-center gap-2 align-middle">
              <p class="text-muted-foreground max-w-screen-md text-sm">
                {notification.body}
              </p>
            </div>
          </div>
          <div class="ml-auto">
            <Dropdown.Root>
              <Dropdown.Trigger>
                {#snippet child({ props })}
                  <Button
                    {...mergeProps(props, {
                      onclick: (e: MouseEvent) => {
                        e.preventDefault();
                        e.stopPropagation();
                      },
                    })}
                    variant="ghost"
                    size="icon"
                    class="rounded-full"
                  >
                    <Ellipsis class="size-4" />
                  </Button>
                {/snippet}
              </Dropdown.Trigger>
              <Dropdown.Content>
                <NotificationMenuContents
                  variant="dropdown"
                  {notification}
                  {novu}
                  {archived}
                  {snoozed}
                  {unread}
                />
              </Dropdown.Content>
            </Dropdown.Root>
          </div>
        </div>
      {/snippet}
    </ContextMenu.Trigger>
    <ContextMenu.Content class="w-52 bg-opacity-20 backdrop-blur-lg backdrop-saturate-150">
      <NotificationMenuContents
        variant="context-menu"
        {notification}
        {novu}
        {archived}
        {snoozed}
        {unread}
      />
    </ContextMenu.Content>
  </ContextMenu.Root>
{/snippet}

{#if notification.redirect}
  <a
    class="contents"
    href={notification.redirect?.url.replace(DASHBOARD_URL, "")}
    onclick={() => $notificationReadMutation.mutate(notification)}
  >
    {@render contents()}
  </a>
{:else}
  {@render contents()}
{/if}
