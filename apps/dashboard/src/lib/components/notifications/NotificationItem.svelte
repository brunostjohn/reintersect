<script lang="ts" module>
  import Bell from "@lucide/svelte/icons/bell";
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import MessageCircleReply from "@lucide/svelte/icons/message-circle-reply";

  export const workflowIdToIconMap = {
    "new-circle-post": MessageCircle,
    "new-post-reply": MessageCircleReply,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as Record<string, any>;

  export type WorkflowId = keyof typeof workflowIdToIconMap;
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { mutators, type queries } from "@reintersect/backend/zero";
  import { Button, ContextMenu, cn, Dropdown, mergeProps } from "@reintersect/ui";
  import NotificationMenuContents from "$lib/components/notifications/NotificationMenuContents.svelte";
  import { useZero } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";

  interface Props {
    notification: NonNullable<QueryResultType<typeof queries.notifications.byId>>;
    previousNotification?: NonNullable<QueryResultType<typeof queries.notifications.byId>>;
    nextNotification?: NonNullable<QueryResultType<typeof queries.notifications.byId>>;
    index: number;
  }

  const { notification, previousNotification, nextNotification, index }: Props = $props();

  const isPreviousNotificationDifferentDay = $derived(
    previousNotification?.createdAt &&
      new Date(previousNotification.createdAt).getDate() !==
        new Date(notification.createdAt).getDate(),
  );
  const isNextNotificationDifferentDay = $derived(
    nextNotification?.createdAt &&
      new Date(nextNotification.createdAt).getDate() !== new Date(notification.createdAt).getDate(),
  );
  const isThisTheFirstNotificationOfAGivenDay = $derived(
    (index === 0 || isPreviousNotificationDifferentDay) &&
      !(isNextNotificationDifferentDay && nextNotification),
  );
  const isThisTheLastNotificationOfAGivenDay = $derived(
    isNextNotificationDifferentDay && !(isPreviousNotificationDifferentDay && previousNotification),
  );

  const notificationGroupTitle = $derived.by(() => {
    if (!isThisTheFirstNotificationOfAGivenDay) return;

    const notificationDate = new Date(notification.createdAt);
    const today = new Date();

    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const twoDaysAgo = new Date();
    twoDaysAgo.setDate(today.getDate() - 2);

    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(today.getDate() - 3);

    // Reset time to compare only dates
    const notificationDateOnly = new Date(
      notificationDate.getFullYear(),
      notificationDate.getMonth(),
      notificationDate.getDate(),
    );
    const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const yesterdayOnly = new Date(
      yesterday.getFullYear(),
      yesterday.getMonth(),
      yesterday.getDate(),
    );
    const twoDaysAgoOnly = new Date(
      twoDaysAgo.getFullYear(),
      twoDaysAgo.getMonth(),
      twoDaysAgo.getDate(),
    );
    const threeDaysAgoOnly = new Date(
      threeDaysAgo.getFullYear(),
      threeDaysAgo.getMonth(),
      threeDaysAgo.getDate(),
    );

    if (notificationDateOnly.getTime() === todayOnly.getTime()) {
      return "Today";
    }
    if (notificationDateOnly.getTime() === yesterdayOnly.getTime()) {
      return "Yesterday";
    }
    if (notificationDateOnly.getTime() === twoDaysAgoOnly.getTime()) {
      return twoDaysAgo.toLocaleDateString("en-US", { weekday: "long" });
    }
    if (notificationDateOnly.getTime() === threeDaysAgoOnly.getTime()) {
      return threeDaysAgo.toLocaleDateString("en-US", { weekday: "long" });
    }
    return notificationDate.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  });

  const isReplyNotification = $derived(
    (notification?.data as Record<string, unknown>)?.workflow === "new-post-reply",
  );
  const replyNotificationAuthors = $derived(
    (notification?.data as Record<string, unknown>)?.replyAuthor ?? [],
  ) as { id: string; avatar: string }[];

  const z = useZero();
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
          class={cn("flex items-center gap-3 py-3 align-middle", {
            "opacity-50":
              notification.isRead && !notification.isArchived && !notification.isSnoozed,
            "pt-0": index === 0,
            "pt-6": isThisTheFirstNotificationOfAGivenDay,
            "pb-8": isThisTheLastNotificationOfAGivenDay,
          })}
        >
          <div class="relative">
            {#if notification.avatar || (isReplyNotification && replyNotificationAuthors.length === 1)}
              <!-- svelte-ignore a11y_missing_attribute -->
              <img
                alt="Profile"
                src={notification.avatar ?? replyNotificationAuthors[0].avatar}
                class="size-10 min-h-10 min-w-10 rounded-full bg-opacity-100 xl:size-12 xl:min-h-12 xl:min-w-12"
              >
              {@const Icon =
                workflowIdToIconMap[
                  ((notification?.data as Record<string, unknown>)?.workflow as string) ?? ""
                ]}
              {#if Icon}
                <div
                  class={cn(
                    "absolute -bottom-1 -right-1 flex size-6 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-muted p-1.5 backdrop-blur-md backdrop-saturate-150",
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
                class="relative grid aspect-square h-10 min-h-10 w-10 min-w-10 grid-cols-2 grid-rows-2 xl:h-12 xl:min-h-12 xl:w-12 xl:min-w-12"
              >
                {#each replyNotificationAuthors
                  .slice(0, 3)
                  .filter(({ id }) => id)
                  .filter(({ avatar }) => avatar) as author, index (author.id)}
                  <!-- svelte-ignore a11y_missing_attribute -->
                  <img
                    alt="Profile"
                    src={author.avatar}
                    class="col-span-1 row-span-1 bg-opacity-100"
                    class:rounded-tl-md={index === 0}
                    class:rounded-bl-md={index === 2}
                    class:rounded-tr-md={index === 1}
                  >
                {/each}
                {#if replyNotificationAuthors.length === 3 || replyNotificationAuthors.length === 2}
                  <div
                    class="row-span-1 flex items-center justify-center bg-muted text-center"
                    class:col-span-2={replyNotificationAuthors.length === 2}
                    class:col-span-1={replyNotificationAuthors.length === 3}
                    class:aspect-square={replyNotificationAuthors.length === 3}
                    class:rounded-br-md={replyNotificationAuthors.length === 3}
                    class:rounded-b-md={replyNotificationAuthors.length === 2}
                  >
                    <p class="mt-[0px] text-[0.5rem]"><MessageCircleReply class="size-3" /></p>
                  </div>
                {/if}
                {#if replyNotificationAuthors.length > 3}
                  <div
                    class="col-span-1 row-span-1 flex aspect-square items-center justify-center rounded-br-md bg-muted text-center"
                  >
                    <p class="mt-[1px] text-[0.5rem]">+{replyNotificationAuthors.length - 3}</p>
                  </div>
                {/if}
              </div>
            {:else}
              {@const Icon = workflowIdToIconMap[((notification as unknown as {workflow: {identifier: string}}).workflow)?.identifier ?? ""]}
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
  <a
    class="contents"
    href={notification.redirectUrl.replace(DASHBOARD_URL, "")}
    onclick={() =>
      z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: true }))}
  >
    {@render contents()}
  </a>
{:else}
  {@render contents()}
{/if}
