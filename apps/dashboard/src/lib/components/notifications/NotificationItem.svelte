<script lang="ts" module>
  import AudioLines from "@lucide/svelte/icons/audio-lines";
  import Bell from "@lucide/svelte/icons/bell";
  import Blocks from "@lucide/svelte/icons/blocks";
  import Bot from "@lucide/svelte/icons/bot";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Hourglass from "@lucide/svelte/icons/hourglass";
  import ListChecks from "@lucide/svelte/icons/list-checks";
  import Mail from "@lucide/svelte/icons/mail";
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import MessageCircleReply from "@lucide/svelte/icons/message-circle-reply";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import Phone from "@lucide/svelte/icons/phone";
  import PhoneIncoming from "@lucide/svelte/icons/phone-incoming";
  import PhoneMissed from "@lucide/svelte/icons/phone-missed";
  import Reply from "@lucide/svelte/icons/reply";
  import Share2 from "@lucide/svelte/icons/share-2";
  import Unplug from "@lucide/svelte/icons/unplug";

  export const workflowIdToIconMap = {
    "agent-conversation-initiated": Bot,
    "agent-conversation-shared": Share2,
    "agent-needs-attention": Bot,
    "agent-needs-attention-shared": Bot,
    "agent-task-outcome": Bot,
    "call-reminder": Phone,
    "call-scheduled": CalendarPlus,
    "call-moved": CalendarClock,
    "call-missed": PhoneMissed,
    "call-nudge": Phone,
    "call-ringing": PhoneIncoming,
    "call-recap-send": Mail,
    "call-started": Phone,
    "call-summary-ready": AudioLines,
    "chat-inline-reply": Reply,
    "connect-call-started": Phone,
    "connect-call-summary-ready": AudioLines,
    "app-publish-requested": Blocks,
    "app-stream-activity": Blocks,
    "conversation-loop-changes": ListChecks,
    "conversation-waiting-on-you": Hourglass,
    "integration-block-notify": Blocks,
    "new-circle-post": MessageCircle,
    "new-direct-message": MessageSquare,
    "new-post-activity": MessageCircleReply,
    "post-decided": Gavel,
    "workspace-integration-needs-reconnect": Unplug,
  } as Record<string, typeof Bell>;

  export type WorkflowId = keyof typeof workflowIdToIconMap;

  const MULTI_LINE_BODY_WORKFLOWS = new Set([
    "call-moved",
    "call-nudge",
    "call-reminder",
    "call-scheduled",
    "call-started",
    "call-summary-ready",
    "connect-call-started",
    "connect-call-summary-ready",
    "conversation-loop-changes",
  ]);
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { NotificationFilterState } from "$lib/components/notifications/notificationFilters";
  import Briefcase from "@lucide/svelte/icons/briefcase";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import {
    Button,
    ContextMenu,
    cn,
    Dropdown,
    FacehashAvatar,
    mergeProps,
    ReintersectMarkAvatar,
  } from "@reintersect/ui";
  import { mutators, type queries } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { AppLogo } from "$lib/components/apps";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { getDayGroupLabel, getDayKey } from "$lib/components/dateGrouping";
  import { AppStreamAvatar } from "$lib/components/identity";
  import NotificationAvatarImage from "$lib/components/notifications/NotificationAvatarImage.svelte";
  import NotificationGroup from "$lib/components/notifications/NotificationGroup.svelte";
  import NotificationMenuContents from "$lib/components/notifications/NotificationMenuContents.svelte";
  import NotificationText from "$lib/components/notifications/NotificationText.svelte";
  import {
    notificationLeadsTheInbox,
    notificationTouchesWork,
  } from "$lib/components/notifications/notificationFilters";
  import {
    getNotificationVisual,
    showsAppIcon,
    toAppAvatar,
  } from "$lib/components/notifications/notificationVisual";
  import ReplyAuthorAvatars from "$lib/components/notifications/ReplyAuthorAvatars.svelte";
  import { useNotificationClick } from "$lib/components/notifications/useNotificationClick";
  import { useNotificationTargetPrefetch } from "$lib/components/notifications/useNotificationTargetPrefetch.svelte";
  import { toNotificationOpenPath } from "$lib/components/ui/notificationNavigation";
  import { useZero } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { useRowInteractive } from "$lib/hooks";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { closeBrowserNotificationsByIds } from "$lib/pushNotifications";
  import { testIdProps } from "$lib/utils";

  interface Props {
    notification: NonNullable<QueryResultType<typeof queries.notifications.byId>>;
    previousNotification?: NonNullable<QueryResultType<typeof queries.notifications.byId>> | null;
    nextNotification?: NonNullable<QueryResultType<typeof queries.notifications.byId>> | null;
    onStatusChange?: (next: NotificationFilterState) => void;
  }

  const { notification, previousNotification, nextNotification, onStatusChange }: Props = $props();

  const authContext = useAuthContext();
  const openNotification = useNotificationClick();

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);
  const entryIntent = usePrefetchIntent();

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const currentDayKey = $derived(getDayKey(notification.createdAt));
  const previousDayKey = $derived(
    previousNotification?.createdAt ? getDayKey(previousNotification.createdAt) : undefined,
  );
  const nextDayKey = $derived(
    nextNotification?.createdAt ? getDayKey(nextNotification.createdAt) : undefined,
  );
  const isFirstNotificationOfDay = $derived(
    previousNotification === null ? false : previousDayKey !== currentDayKey,
  );
  const isLastNotificationOfDay = $derived(
    nextNotification === null ? false : nextDayKey !== currentDayKey,
  );

  const notificationGroupTitle = $derived(
    isFirstNotificationOfDay ? getDayGroupLabel(currentDayKey, notification.createdAt) : undefined,
  );

  const touchesWork = $derived(notificationTouchesWork(notification.relevance));
  const leadsTheInbox = $derived(
    notificationLeadsTheInbox({
      id: notification.id,
      isArchived: notification.isArchived,
      isRead: notification.isRead,
      touchesWork,
    }),
  );

  const notificationVisual = $derived(
    getNotificationVisual({ avatar: notification.avatar, data: notification.data }),
  );
  const initialWorkflowVariant = untrack(() => notificationVisual.workflowVariant);
  const animateVariantTransition = $derived(
    initialWorkflowVariant === "single" && notificationVisual.workflowVariant === "multiple",
  );
  const multiLineBody = $derived(MULTI_LINE_BODY_WORKFLOWS.has(notificationVisual.workflow ?? ""));
  const primaryReplyAuthor = $derived(
    notificationVisual.replyAuthors.length === 1 ? notificationVisual.replyAuthors[0] : undefined,
  );
  const appIcon = $derived(showsAppIcon(notificationVisual));

  const z = useZero();
  useNotificationTargetPrefetch(
    () =>
      entryIntent.active || (interactive.ready && !notification.isRead)
        ? notification.redirectUrl
        : undefined,
    () => entryIntent.active,
  );

  const markRead = () => {
    z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: true }));
    void closeBrowserNotificationsByIds([notification.id]);
  };
</script>

{#snippet workflowBadge()}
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
{/snippet}

{#snippet iconCircle(Icon: typeof Bell)}
  <div class="flex size-10 items-center justify-center rounded-full bg-muted xl:size-12">
    <Icon class="size-5 xl:size-6" />
  </div>
{/snippet}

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
    aria-label={m.notifications_item_actions()}
    class="size-10 rounded-full xl:size-9"
  >
    <Ellipsis class="size-4" />
  </Button>
{/snippet}

{#snippet rowBody(triggerProps: Record<string, unknown>)}
  <div
    {...triggerProps}
    {...testIdProps("notificationItem")}
    bind:this={rowElement}
    data-permalink-ring=""
    class={cn(
      "-mx-3 flex items-center gap-3 rounded-xl px-3 py-3 align-middle transition-colors motion-reduce:animate-none [@media(hover:hover){&:hover}]:bg-muted",
      {
        "animate-in fade-in-0 duration-150": animateVariantTransition,
        "opacity-50": notification.isRead && !notification.isArchived && !notification.isSnoozed,
        "mt-3": isFirstNotificationOfDay,
        "mb-5": isLastNotificationOfDay,
      },
    )}
  >
    <div class="relative">
      {#if appIcon}
        {@render iconCircle(Blocks)}
      {:else if notificationVisual.integrationApp}
        <AppLogo
          appId={notificationVisual.integrationApp.id}
          name={notificationVisual.integrationApp.name}
          iconAssetId={notificationVisual.integrationApp.iconAssetId}
          size="toast"
          class="size-10 xl:size-12"
        />
        {@render workflowBadge()}
      {:else if notificationVisual.appStream}
        <AppStreamAvatar avatar={notificationVisual.appStream.avatar} class="size-10 xl:size-12" />
        {@render workflowBadge()}
      {:else if notificationVisual.replyAuthors.length > 1}
        <ReplyAuthorAvatars
          authors={notificationVisual.replyAuthors}
          class="h-10 min-h-10 w-10 min-w-10 xl:h-12 xl:min-h-12 xl:w-12 xl:min-w-12"
        />
      {:else if notificationVisual.notificationAvatar || primaryReplyAuthor}
        {#if primaryReplyAuthor?.kind === "agent"}
          <ReintersectMarkAvatar
            label={primaryReplyAuthor.name}
            class="size-10 min-h-10 min-w-10 xl:size-12 xl:min-h-12 xl:min-w-12"
          />
        {:else if primaryReplyAuthor?.kind === "app"}
          <AppStreamAvatar
            avatar={toAppAvatar(notificationVisual.notificationAvatar ?? primaryReplyAuthor.avatar)}
            class="size-10 xl:size-12"
          />
        {:else if primaryReplyAuthor?.kind === "external"}
          <ExternalPersonAvatar
            id={primaryReplyAuthor.id}
            name={primaryReplyAuthor.name}
            imageUrl={notificationVisual.notificationAvatar ?? primaryReplyAuthor.avatar}
            sizes="48px"
            class="size-10 min-h-10 min-w-10 xl:size-12 xl:min-h-12 xl:min-w-12"
          />
        {:else if primaryReplyAuthor}
          <FacehashAvatar
            id={primaryReplyAuthor.id}
            name={primaryReplyAuthor.name}
            imageUrl={notificationVisual.notificationAvatar ?? primaryReplyAuthor.avatar}
            class="size-10 min-h-10 min-w-10 xl:size-12 xl:min-h-12 xl:min-w-12"
          />
        {:else if notificationVisual.notificationAvatar}
          <NotificationAvatarImage
            imageUrl={notificationVisual.notificationAvatar}
            class="size-10 min-h-10 min-w-10 rounded-full bg-opacity-100 xl:size-12 xl:min-h-12 xl:min-w-12"
          />
        {/if}
        {@render workflowBadge()}
      {:else}
        {@render iconCircle(workflowIdToIconMap[notificationVisual.workflow ?? ""] ?? Bell)}
      {/if}
    </div>
    <div class="min-w-0 flex-1">
      {#if touchesWork}
        <span
          {...testIdProps("notificationTouchesWork")}
          class={cn(
            "mb-1 flex w-fit items-center gap-1.5 text-[11px] font-semibold uppercase leading-none tracking-wide",
            leadsTheInbox ? "text-brand-700 dark:text-brand-300" : "text-muted-foreground",
          )}
        >
          <Briefcase class="size-3.5 shrink-0" aria-hidden="true" />
          {m.notifications_item_touches_your_work()}
        </span>
      {/if}
      <NotificationText
        plain={notification.subject ?? ""}
        rich={notification.richSubject}
        type="title"
        memoKey={`${notification.id}:subject:${notification.updatedAt}`}
        class="line-clamp-1 text-base font-semibold xl:text-lg"
      />
      <NotificationText
        plain={notification.body}
        rich={notification.richBody}
        type="comments"
        memoKey={`${notification.id}:body:${notification.updatedAt}`}
        class={cn(
          "line-clamp-2 max-w-screen-md text-xs text-muted-foreground xl:text-sm",
          multiLineBody && "line-clamp-3 whitespace-pre-line",
        )}
      />
    </div>
    <div class="shrink-0">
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
    <NotificationGroup text={notificationGroupTitle} />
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
  <a
    class="contents"
    {@attach entryIntent.attach}
    href={toNotificationOpenPath({ organizationId: authContext.orgId, origin: DASHBOARD_URL, redirectUrl: notification.redirectUrl, notificationId: notification.id, notificationType: notification.notificationType, channel: "notification_center" })}
    onclick={(event) => {
      markRead();
      openNotification(event);
    }}
  >
    {@render contents()}
  </a>
{:else}
  {@render contents()}
{/if}
