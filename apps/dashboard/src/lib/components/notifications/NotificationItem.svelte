<script lang="ts" module>
  import Bell from "@lucide/svelte/icons/bell";
  import Gavel from "@lucide/svelte/icons/gavel";
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import MessageCircleReply from "@lucide/svelte/icons/message-circle-reply";
  import MessageSquare from "@lucide/svelte/icons/message-square";

  export const workflowIdToIconMap = {
    "new-circle-post": MessageCircle,
    "new-direct-message": MessageSquare,
    "new-post-reply": MessageCircleReply,
    "new-post-subreply": MessageCircleReply,
    "post-decided": Gavel,
  } as Record<string, typeof Bell>;

  export type WorkflowId = keyof typeof workflowIdToIconMap;

  const dayLabelCache = new Map<string, string>();

  const dayLabelFor = (dayKey: string, createdAt: number | string, format: "weekday" | "date") => {
    const cacheKey = `${format}:${dayKey}`;
    const cached = dayLabelCache.get(cacheKey);
    if (cached !== undefined) return cached;
    const label =
      format === "weekday"
        ? new Date(createdAt).toLocaleDateString("en-US", { weekday: "long" })
        : new Date(createdAt).toLocaleDateString("en-US", {
            year: "numeric",
            month: "long",
            day: "numeric",
          });
    dayLabelCache.set(cacheKey, label);
    return label;
  };
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { NotificationFilterState } from "$lib/components/notifications/notificationFilters";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { Button, ContextMenu, cn, Dropdown, FacehashAvatar, mergeProps } from "@reintersect/ui";
  import { mutators, type queries } from "@reintersect/zero";
  import { getNotificationDayKey } from "$lib/components/notifications/dateGrouping";
  import NotificationMenuContents from "$lib/components/notifications/NotificationMenuContents.svelte";
  import { getNotificationVisual } from "$lib/components/notifications/notificationVisual";
  import ReplyAuthorAvatars from "$lib/components/notifications/ReplyAuthorAvatars.svelte";
  import { useNotificationTargetPrefetch } from "$lib/components/notifications/useNotificationTargetPrefetch.svelte";
  import { useZero } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { useRowInteractive } from "$lib/hooks";
  import { closeBrowserNotificationsByIds } from "$lib/pushNotifications";

  interface Props {
    notification: NonNullable<QueryResultType<typeof queries.notifications.byId>>;
    previousNotification?: NonNullable<QueryResultType<typeof queries.notifications.byId>> | null;
    nextNotification?: NonNullable<QueryResultType<typeof queries.notifications.byId>> | null;
    onStatusChange?: (next: NotificationFilterState) => void;
  }

  const { notification, previousNotification, nextNotification, onStatusChange }: Props = $props();

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const currentDayKey = $derived(getNotificationDayKey(notification.createdAt));
  const previousDayKey = $derived(
    previousNotification?.createdAt
      ? getNotificationDayKey(previousNotification.createdAt)
      : undefined,
  );
  const nextDayKey = $derived(
    nextNotification?.createdAt ? getNotificationDayKey(nextNotification.createdAt) : undefined,
  );
  const isFirstNotificationOfDay = $derived(
    previousNotification === null ? false : previousDayKey !== currentDayKey,
  );
  const isLastNotificationOfDay = $derived(
    nextNotification === null ? false : nextDayKey !== currentDayKey,
  );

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

    if (currentDayKey === dayKeyDaysAgo(2) || currentDayKey === dayKeyDaysAgo(3)) {
      return dayLabelFor(currentDayKey, notification.createdAt, "weekday");
    }
    return dayLabelFor(currentDayKey, notification.createdAt, "date");
  });

  const notificationVisual = $derived(
    getNotificationVisual({ avatar: notification.avatar, data: notification.data }),
  );
  const primaryReplyAuthor = $derived(
    notificationVisual.replyAuthors.length === 1 ? notificationVisual.replyAuthors[0] : undefined,
  );

  const z = useZero();
  useNotificationTargetPrefetch(() => (interactive.ready ? notification.redirectUrl : undefined));

  const markRead = () => {
    z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: true }));
    void closeBrowserNotificationsByIds([notification.id]);
  };
</script>

{#snippet actionsButton(triggerProps: Record<string, unknown>)}
  <Button
    {...mergeProps(triggerProps, {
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

{#snippet rowBody(triggerProps: Record<string, unknown>)}
  <div
    {...triggerProps}
    bind:this={rowElement}
    data-permalink-ring=""
    class={cn(
      "-mx-3 flex items-center gap-3 rounded-xl px-3 py-3 align-middle transition-colors [@media(hover:hover){&:hover}]:bg-muted",
      {
        "opacity-50": notification.isRead && !notification.isArchived && !notification.isSnoozed,
        "mt-3": isFirstNotificationOfDay,
        "mb-5": isLastNotificationOfDay,
      },
    )}
  >
    <div class="relative">
      {#if notificationVisual.replyAuthors.length > 1}
        <ReplyAuthorAvatars
          authors={notificationVisual.replyAuthors}
          class="h-10 min-h-10 w-10 min-w-10 xl:h-12 xl:min-h-12 xl:w-12 xl:min-w-12"
        />
      {:else if notificationVisual.notificationAvatar || primaryReplyAuthor}
        {#if primaryReplyAuthor}
          <FacehashAvatar
            id={primaryReplyAuthor.id}
            name={primaryReplyAuthor.name}
            imageUrl={notificationVisual.notificationAvatar ?? primaryReplyAuthor.avatar}
            class="size-10 min-h-10 min-w-10 xl:size-12 xl:min-h-12 xl:min-w-12"
          />
        {:else if notificationVisual.notificationAvatar}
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
        <div class="flex size-10 items-center justify-center rounded-full bg-muted xl:size-12">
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
      <Dropdown.Root bind:open={dropdownOpen}>
        <Dropdown.Trigger disabled={!interactive.ready}>
          {#snippet child({ props })}
            {@render actionsButton(props)}
          {/snippet}
        </Dropdown.Trigger>
        {#if dropdownOpen}
          <Dropdown.Content>
            <NotificationMenuContents variant="dropdown" {notification} {onStatusChange} />
          </Dropdown.Content>
        {/if}
      </Dropdown.Root>
    </div>
  </div>
{/snippet}

{#snippet contents()}
  {#if notificationGroupTitle}
    <div class="flex items-center gap-2 align-middle">
      <p class="w-fit min-w-fit text-sm font-semibold uppercase text-muted-foreground">
        {notificationGroupTitle}
      </p>
      <div aria-hidden="true" class="h-px w-full bg-border"></div>
    </div>
  {/if}
  <ContextMenu.Root bind:open={contextMenuOpen}>
    <ContextMenu.Trigger disabled={!interactive.ready}>
      {#snippet child({ props })}
        {@render rowBody(props)}
      {/snippet}
    </ContextMenu.Trigger>
    {#if contextMenuOpen}
      <ContextMenu.Content class="w-52 bg-opacity-20 backdrop-blur-lg backdrop-saturate-150">
        <NotificationMenuContents variant="context-menu" {notification} {onStatusChange} />
      </ContextMenu.Content>
    {/if}
  </ContextMenu.Root>
{/snippet}

{#if notification.redirectUrl}
  <a class="contents" href={notification.redirectUrl.replace(DASHBOARD_URL, "")} onclick={markRead}>
    {@render contents()}
  </a>
{:else}
  {@render contents()}
{/if}
