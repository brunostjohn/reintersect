<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import Bell from "@lucide/svelte/icons/bell";
  import { FacehashAvatar } from "@reintersect/ui";
  import { cn } from "@reintersect/ui/utils";
  import { Debounced } from "runed";
  import NotificationAvatarImage from "$lib/components/notifications/NotificationAvatarImage.svelte";
  import { workflowIdToIconMap } from "$lib/components/notifications/NotificationItem.svelte";
  import { getNotificationVisual } from "$lib/components/notifications/notificationVisual";
  import ReplyAuthorAvatars from "$lib/components/notifications/ReplyAuthorAvatars.svelte";
  import { toNotificationOpenPath } from "$lib/components/ui/notificationNavigation";
  import { DASHBOARD_URL } from "$lib/constants";

  interface Props {
    notification: Omit<
      QueryResultType<typeof queries.notifications.list>[number],
      "primaryActionIsCompleted" | "secondaryActionIsCompleted"
    >;
    organizationId?: string;
    closeToast?: () => void;
  }

  const { notification, organizationId, closeToast }: Props = $props();

  const notificationVisual = $derived(
    getNotificationVisual({ avatar: notification.avatar, data: notification.data }),
  );
  const primaryReplyAuthor = $derived(
    notificationVisual.replyAuthors.length === 1 ? notificationVisual.replyAuthors[0] : undefined,
  );
  const Icon = $derived(workflowIdToIconMap[notificationVisual.workflow ?? ""]);

  let toastParent = $state<HTMLDivElement>();

  const getToastParent = () => toastParent?.parentElement;

  const isParentSwiping = () => getToastParent()?.dataset.swiping === "true";

  let swiping = $state(false);

  const isParentSwipingRef = new Debounced(() => swiping, 20);
</script>

{#snippet contents()}
  <div
    class="toast group flex w-fit max-w-screen-lg items-center gap-3 rounded-xl border border-border bg-background p-4 align-middle text-foreground shadow-lg"
  >
    <div class="relative size-12">
      {#if notificationVisual.replyAuthors.length > 1}
        <ReplyAuthorAvatars authors={notificationVisual.replyAuthors} class="size-12" />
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
      {#if notificationVisual.replyAuthors.length <= 1 && (primaryReplyAuthor || notificationVisual.notificationAvatar) && Icon}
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
    <div>
      <div class="flex items-center gap-1 align-middle">
        <p class="mb-1 text-lg font-semibold leading-tight">{notification.subject}</p>
      </div>
      <div class="flex items-center gap-2 align-middle">
        <p class="max-w-screen-md text-sm text-muted-foreground">{notification.body}</p>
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
        if (isParentSwipingRef.current) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }

        closeToast?.();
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
  :global([data-sonner-toaster]:has([data-notification-toast])) {
    width: 100vw;
  }
</style>
