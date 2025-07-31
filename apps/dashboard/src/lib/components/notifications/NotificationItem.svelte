<script lang="ts">
  import { Button, cn, Dropdown, ContextMenu, mergeProps } from "@reintersect/ui";
  import type { Notification } from "./NotificationsList.svelte";
  import { Ellipsis } from "@reintersect/ui/icons";
  import NotificationMenuContents from "./NotificationMenuContents.svelte";
  import type { Novu } from "@novu/js";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { novuQueryKey, type InfiniteNotifications } from "./novuQuery.svelte";
  import { useSession } from "$lib/hooks";
  import { toast } from "svelte-sonner";

  interface Props {
    notification: Notification;
    novu: Novu;
  }

  const { notification, novu }: Props = $props();

  const queryClient = useQueryClient();
  const session = useSession();

  const notificationReadMutation = createMutation({
    mutationFn: async ({ id }: Notification) => await novu.notifications.inboxService.read(id),
    mutationKey: ["novu", "notifications", "read"],
    onMutate: async (newNotification) => {
      const oldData = queryClient.getQueryData<InfiniteNotifications>(novuQueryKey(session));

      queryClient.setQueryData<InfiniteNotifications>(novuQueryKey(session), (oldData) => {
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
      });

      return {
        oldData,
      };
    },
    onSuccess: (data, notification, { oldData }) => {
      queryClient.invalidateQueries({
        queryKey: novuQueryKey(session),
      });
    },
    onError: (error, notification, { oldData }) => {
      toast.error("Failed to mark as read");
      queryClient.setQueryData<InfiniteNotifications>(novuQueryKey(session), oldData);
    },
  });
</script>

{#snippet contents()}
  <ContextMenu.Root>
    <ContextMenu.Trigger>
      {#snippet child({ props })}
        <div
          {...props}
          class={cn("flex items-center gap-3 align-middle", { "opacity-50": notification.isRead })}
        >
          <img src={notification.avatar} alt={"abcd"} class="size-12 rounded-full" />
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
              <Dropdown.Content class="w-52 bg-opacity-20 backdrop-blur-lg backdrop-saturate-150">
                <NotificationMenuContents variant="dropdown" {notification} {novu} />
              </Dropdown.Content>
            </Dropdown.Root>
          </div>
        </div>
      {/snippet}
    </ContextMenu.Trigger>
    <ContextMenu.Content class="w-52 bg-opacity-20 backdrop-blur-lg backdrop-saturate-150">
      <NotificationMenuContents variant="context-menu" {notification} {novu} />
    </ContextMenu.Content>
  </ContextMenu.Root>
{/snippet}

{#if notification.redirect}
  <a
    class="contents"
    href={notification.redirect?.url}
    target={notification.redirect?.target ?? "_self"}
    onclick={() => $notificationReadMutation.mutate(notification)}
  >
    {@render contents()}
  </a>
{:else}
  {@render contents()}
{/if}
