<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import Bell from "@lucide/svelte/icons/bell";
  import Blocks from "@lucide/svelte/icons/blocks";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { FacehashAvatar, ReintersectMarkAvatar } from "@reintersect/ui";
  import { cn } from "@reintersect/ui/utils";
  import { setContext, untrack } from "svelte";
  import { AppLogo } from "$lib/components/apps";
  import { AppStreamAvatar } from "$lib/components/identity";
  import NotificationAvatarImage from "$lib/components/notifications/NotificationAvatarImage.svelte";
  import { workflowIdToIconMap } from "$lib/components/notifications/NotificationItem.svelte";
  import NotificationText from "$lib/components/notifications/NotificationText.svelte";
  import {
    getNotificationVisual,
    showsAppIcon,
    toAppAvatar,
  } from "$lib/components/notifications/notificationVisual";
  import ReplyAuthorAvatars from "$lib/components/notifications/ReplyAuthorAvatars.svelte";
  import { toNotificationOpenPath } from "$lib/components/ui/notificationNavigation";
  import { DASHBOARD_URL } from "$lib/constants";

  interface Props {
    notification: Omit<
      NonNullable<QueryResultType<typeof queries.notifications.byId>>,
      "primaryActionIsCompleted" | "secondaryActionIsCompleted"
    >;
    organizationId?: string;
    closeToast?: () => void;
    contexts?: Map<unknown, unknown>;
  }

  const { notification, organizationId, closeToast, contexts }: Props = $props();

  for (const [key, value] of untrack(() => contexts) ?? []) setContext(key, value);

  const notificationVisual = $derived(
    getNotificationVisual({ avatar: notification.avatar, data: notification.data }),
  );
  const primaryReplyAuthor = $derived(
    notificationVisual.replyAuthors.length === 1 ? notificationVisual.replyAuthors[0] : undefined,
  );
  const Icon = $derived(workflowIdToIconMap[notificationVisual.workflow ?? ""]);
  const appIcon = $derived(showsAppIcon(notificationVisual));

  let toastParent = $state<HTMLDivElement>();

  const getToastParent = () => toastParent?.parentElement;

  let swiped = $state(false);
</script>

{#snippet contents()}
  <div
    class="toast group flex w-fit max-w-[min(36rem,calc(100vw-2rem))] items-center gap-3 rounded-xl border border-border bg-background p-4 align-middle text-foreground shadow-lg"
  >
    <div class="relative size-12 shrink-0">
      {#if appIcon}
        <div class="flex size-12 items-center justify-center rounded-full bg-muted">
          <Blocks class="size-6" />
        </div>
      {:else if notificationVisual.integrationApp}
        <AppLogo
          appId={notificationVisual.integrationApp.id}
          name={notificationVisual.integrationApp.name}
          iconAssetId={notificationVisual.integrationApp.iconAssetId}
          size="toast"
        />
      {:else if notificationVisual.appStream}
        <AppStreamAvatar avatar={notificationVisual.appStream.avatar} class="size-12" />
      {:else if notificationVisual.replyAuthors.length > 1}
        <ReplyAuthorAvatars authors={notificationVisual.replyAuthors} class="size-12" />
      {:else if primaryReplyAuthor?.kind === "agent"}
        <ReintersectMarkAvatar label={primaryReplyAuthor.name} class="size-12 min-h-12 min-w-12" />
      {:else if primaryReplyAuthor?.kind === "app"}
        <AppStreamAvatar
          avatar={toAppAvatar(notificationVisual.notificationAvatar ?? primaryReplyAuthor.avatar)}
          class="size-12"
        />
      {:else if primaryReplyAuthor?.kind === "external"}
        <ExternalPersonAvatar
          id={primaryReplyAuthor.id}
          name={primaryReplyAuthor.name}
          imageUrl={notificationVisual.notificationAvatar ?? primaryReplyAuthor.avatar}
          sizes="48px"
          class="size-12 min-h-12 min-w-12"
        />
      {:else if primaryReplyAuthor}
        <FacehashAvatar
          id={primaryReplyAuthor.id}
          name={primaryReplyAuthor.name}
          imageUrl={notificationVisual.notificationAvatar ?? primaryReplyAuthor.avatar}
          class="size-12 min-h-12 min-w-12"
        />
      {:else if notificationVisual.notificationAvatar}
        <NotificationAvatarImage
          imageUrl={notificationVisual.notificationAvatar}
          class="size-12 min-h-12 min-w-12 rounded-full bg-opacity-100"
        />
      {:else}
        <div class="flex size-12 items-center justify-center rounded-full bg-muted">
          {#if Icon}
            <Icon class="size-6" />
          {:else}
            <Bell class="size-6" />
          {/if}
        </div>
      {/if}
      {#if !appIcon && notificationVisual.replyAuthors.length <= 1 && (notificationVisual.appStream || notificationVisual.integrationApp || primaryReplyAuthor || notificationVisual.notificationAvatar) && Icon}
        <div
          class={cn(
            "absolute -bottom-1 -right-1 flex size-6 items-center justify-center overflow-hidden rounded-full border border-border bg-muted p-1.5 backdrop-blur-md backdrop-saturate-150",
            {
              "bg-opacity-20": !(
                notification.isRead &&
                !notification.isArchived &&
                !notification.isSnoozed
              ),
            },
          )}
        >
          <Icon />
        </div>
      {/if}
    </div>
    <div class="min-w-0">
      <div class="flex items-center gap-1 align-middle">
        <NotificationText
          plain={notification.subject ?? ""}
          rich={notification.richSubject}
          type="title"
          memoKey={`${notification.id}:subject:${notification.updatedAt}`}
          class="mb-1 line-clamp-2 max-h-[2lh] min-w-0 break-words text-lg font-semibold leading-tight"
        />
      </div>
      <div class="flex items-center gap-2 align-middle">
        <NotificationText
          plain={notification.body}
          rich={notification.richBody}
          type="comments"
          memoKey={`${notification.id}:body:${notification.updatedAt}`}
          class="line-clamp-3 max-h-[3lh] min-w-0 max-w-screen-md break-words text-sm leading-5 text-muted-foreground"
        />
      </div>
    </div>
  </div>
{/snippet}

<div
  data-notification-toast
  class="flex w-full items-center justify-center"
  bind:this={toastParent}
>
  {#if notification.redirectUrl}
    <a
      class="contents"
      href={toNotificationOpenPath({
          notificationId: notification.id,
          notificationType: notification.notificationType,
          channel: "toast",
        organizationId,
        origin: DASHBOARD_URL,
        redirectUrl: notification.redirectUrl,
      })}
      onclick={(event) => {
        if (event.detail !== 0 && swiped) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }

        closeToast?.();
      }}
      onpointerdown={() => {
        swiped = false;
      }}
      onpointerup={() => {
        swiped = getToastParent()?.dataset.swiped === "true";
      }}
    >
      {@render contents()}
    </a>
  {:else}
    {@render contents()}
  {/if}
</div>

<style>
  .toast :global(.notification-text :is(ul, ol, li)) {
    margin-block: 0;
  }

  :global([data-sonner-toaster]:has([data-notification-toast])) {
    width: 100vw;
    pointer-events: none;
  }

  :global(
    [data-sonner-toaster]:has([data-notification-toast])
      > [data-sonner-toast][data-visible="true"]:not(:has([data-notification-toast]))
  ) {
    pointer-events: auto;
  }

  :global([data-sonner-toast][data-visible="true"]) .toast {
    pointer-events: auto;
  }
</style>
