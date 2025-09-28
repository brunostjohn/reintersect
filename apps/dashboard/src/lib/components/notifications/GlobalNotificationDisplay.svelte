<script lang="ts">
  import { workflowIdToIconMap } from "./NotificationItem.svelte";
  import { cn } from "@reintersect/ui/utils";
  import { Bell } from "@reintersect/ui/icons";
  import { Debounced } from "runed";
  import { DASHBOARD_URL } from "$lib/constants";
  import { createEventDispatcher } from "svelte";
  import type { NotificationsResult } from "@reintersect/backend/zeroSchema";

  const dispatch = createEventDispatcher();

  interface Props {
    notification: NotificationsResult[number];
  }

  const { notification }: Props = $props();

  const Icon = $derived(
    workflowIdToIconMap[(notification?.data as Record<string, unknown>)?.workflow ?? ""]
  );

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
    class="toast border-border bg-background text-foreground group flex w-fit max-w-screen-lg items-center gap-3 rounded-xl border p-4 align-middle shadow-lg"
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
  {#if notification.redirectUrl}
    <a
      class="contents"
      href={notification.redirectUrl?.replace(DASHBOARD_URL, "")}
      onclick={(e) => {
        if (isParentSwipingRef.current) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }

        if (!isParentSwipingRef.current) {
          // $notificationReadMutation.mutate(notification);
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
