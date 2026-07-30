<script lang="ts" module>
  import Bell from "@lucide/svelte/icons/bell";
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import MessageCircleReply from "@lucide/svelte/icons/message-circle-reply";
  import MessageSquare from "@lucide/svelte/icons/message-square";

  export const workflowIdToIconMap = {
    "new-circle-post": MessageCircle,
    "new-direct-message": MessageSquare,
    "new-post-reply": MessageCircleReply,
    "new-post-subreply": MessageCircleReply,
  } as Record<string, typeof Bell>;

  export type WorkflowId = keyof typeof workflowIdToIconMap;
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { Button, ContextMenu, cn, Dropdown, FacehashAvatar, mergeProps } from "@reintersect/ui";
  import { mutators, type queries } from "@reintersect/zero";
  import { getNotificationDayKey } from "$lib/components/notifications/dateGrouping";
  import NotificationMenuContents from "$lib/components/notifications/NotificationMenuContents.svelte";
  import { getNotificationVisual } from "$lib/components/notifications/notificationVisual";
  import { useNotificationTargetPrefetch } from "$lib/components/notifications/useNotificationTargetPrefetch.svelte";
  import { useZero } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { closeBrowserNotificationsByIds } from "$lib/pushNotifications";

  interface Props {
    notification: NonNullable<QueryResultType<typeof queries.notifications.byId>>;
    previousNotification?: NonNullable<QueryResultType<typeof queries.notifications.byId>>;
    nextNotification?: NonNullable<QueryResultType<typeof queries.notifications.byId>>;
  }

  const { notification, previousNotification, nextNotification }: Props = $props();

  const currentDayKey = $derived(getNotificationDayKey(notification.createdAt));
  const previousDayKey = $derived(
    previousNotification?.createdAt
      ? getNotificationDayKey(previousNotification.createdAt)
      : undefined,
  );
  const nextDayKey = $derived(
    nextNotification?.createdAt ? getNotificationDayKey(nextNotification.createdAt) : undefined,
  );
  const isFirstNotificationOfDay = $derived(previousDayKey !== currentDayKey);
  const isLastNotificationOfDay = $derived(nextDayKey !== currentDayKey);

  const notificationGroupTitle = $derived.by(() => {
    if (!isFirstNotificationOfDay) return;

    const dayKeyDaysAgo = (daysAgo: number) => {
      // eslint-disable-next-line svelte/prefer-svelte-reactivity
      const date = new Date();
      date.setDate(date.getDate() - daysAgo);
      return getNotificationDayKey(date);
    };

    if (currentDayKey === dayKeyDaysAgo(0)) return "Today";
    if (currentDayKey === dayKeyDaysAgo(1)) return "Yesterday";

    const notificationDate = new Date(notification.createdAt);
    if (currentDayKey === dayKeyDaysAgo(2) || currentDayKey === dayKeyDaysAgo(3)) {
      return notificationDate.toLocaleDateString("en-US", { weekday: "long" });
    }
    return notificationDate.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  });

  const notificationVisual = $derived(
    getNotificationVisual({ avatar: notification.avatar, data: notification.data }),
  );
  const primaryReplyAuthor = $derived(
    notificationVisual.replyAuthors.length === 1 ? notificationVisual.replyAuthors[0] : undefined,
  );

  const z = useZero();
  useNotificationTargetPrefetch(() => notification.redirectUrl);

  const markRead = () => {
    z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: true }));
    void closeBrowserNotificationsByIds([notification.id]);
  };
</script>

{#snippet contents()}
  {#if notificationGroupTitle}
    <div class="flex items-center gap-2 align-middle">
      <p class="w-fit min-w-fit text-sm font-semibold uppercase text-muted-foreground">
        {notificationGroupTitle}
      </p>
      <div aria-hidden="true" class="h-px w-full bg-border"></div>
    </div>
  {/if}
  <ContextMenu.Root>
    <ContextMenu.Trigger>
      {#snippet child({ props })}
        <div
          {...props}
          class={cn(
            "-mx-3 flex items-center gap-3 rounded-xl px-3 py-3 align-middle transition-colors [@media(hover:hover){&:hover}]:bg-muted",
            {
              "opacity-50":
                notification.isRead && !notification.isArchived && !notification.isSnoozed,
              "mt-3": isFirstNotificationOfDay,
              "mb-5": isLastNotificationOfDay,
            },
          )}
        >
          <div class="relative">
            {#if notificationVisual.replyAuthors.length > 1}
              <div
                class="relative grid aspect-square h-10 min-h-10 w-10 min-w-10 grid-cols-2 grid-rows-2 xl:h-12 xl:min-h-12 xl:w-12 xl:min-w-12"
              >
                {#each notificationVisual.replyAuthors.slice(0, 3) as author, index (author.id)}
                  <FacehashAvatar
                    id={author.id}
                    name={author.name}
                    imageUrl={author.avatar}
                    class={cn("col-span-1 row-span-1 size-full rounded-none", {
                      "rounded-tl-md": index === 0,
                      "rounded-bl-md": index === 2,
                      "rounded-tr-md": index === 1,
                    })}
                  />
                {/each}
                {#if notificationVisual.replyAuthors.length === 3 || notificationVisual.replyAuthors.length === 2}
                  <div
                    class="row-span-1 flex items-center justify-center bg-muted text-center"
                    class:col-span-2={notificationVisual.replyAuthors.length === 2}
                    class:col-span-1={notificationVisual.replyAuthors.length === 3}
                    class:aspect-square={notificationVisual.replyAuthors.length === 3}
                    class:rounded-br-md={notificationVisual.replyAuthors.length === 3}
                    class:rounded-b-md={notificationVisual.replyAuthors.length === 2}
                  >
                    <p class="mt-[0px] text-[0.5rem]"><MessageCircleReply class="size-3" /></p>
                  </div>
                {/if}
                {#if notificationVisual.replyAuthors.length > 3}
                  <div
                    class="col-span-1 row-span-1 flex aspect-square items-center justify-center rounded-br-md bg-muted text-center"
                  >
                    <p class="mt-[1px] text-[0.5rem]">
                      +{notificationVisual.replyAuthors.length - 3}
                    </p>
                  </div>
                {/if}
              </div>
            {:else if notificationVisual.notificationAvatar || primaryReplyAuthor}
              {#if primaryReplyAuthor}
                <FacehashAvatar
                  id={primaryReplyAuthor.id}
                  name={primaryReplyAuthor.name}
                  imageUrl={notificationVisual.notificationAvatar ?? primaryReplyAuthor.avatar}
                  class="size-10 min-h-10 min-w-10 xl:size-12 xl:min-h-12 xl:min-w-12"
                />
              {:else if notificationVisual.notificationAvatar}
                <!-- svelte-ignore a11y_missing_attribute -->
                <img
                  alt="Profile"
                  src={notificationVisual.notificationAvatar}
                  class="size-10 min-h-10 min-w-10 rounded-full bg-opacity-100 xl:size-12 xl:min-h-12 xl:min-w-12"
                >
              {/if}
              {@const Icon = workflowIdToIconMap[notificationVisual.workflow ?? ""]}
              {#if Icon}
                <div
                  class={cn(
                    "absolute -bottom-1 -right-1 flex size-6 items-center justify-center overflow-hidden rounded-full border border-border bg-muted p-1.5 backdrop-blur-md backdrop-saturate-150",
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
              {@const Icon = workflowIdToIconMap[notificationVisual.workflow ?? ""]}
              <div
                class="flex size-10 items-center justify-center rounded-full bg-muted xl:size-12"
              >
                {#if Icon}
                  <Icon class="size-5 xl:size-6" />
                {:else}
                  <Bell class="size-5 xl:size-6" />
                {/if}
              </div>
            {/if}
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-1 align-middle">
              <p class="truncate text-base font-semibold xl:text-lg">{notification.subject}</p>
            </div>
            <div class="flex items-center gap-2 align-middle">
              <p class="max-w-screen-md truncate text-xs text-muted-foreground xl:text-sm">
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
                    class="size-10 rounded-full xl:size-9"
                  >
                    <Ellipsis class="size-4" />
                  </Button>
                {/snippet}
              </Dropdown.Trigger>
              <Dropdown.Content>
                <NotificationMenuContents variant="dropdown" {notification} />
              </Dropdown.Content>
            </Dropdown.Root>
          </div>
        </div>
      {/snippet}
    </ContextMenu.Trigger>
    <ContextMenu.Content class="w-52 bg-opacity-20 backdrop-blur-lg backdrop-saturate-150">
      <NotificationMenuContents variant="context-menu" {notification} />
    </ContextMenu.Content>
  </ContextMenu.Root>
{/snippet}

{#if notification.redirectUrl}
  <a class="contents" href={notification.redirectUrl.replace(DASHBOARD_URL, "")} onclick={markRead}>
    {@render contents()}
  </a>
{:else}
  {@render contents()}
{/if}
