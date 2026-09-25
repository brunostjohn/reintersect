<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { captureException } from "@sentry/sveltekit";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { openNotificationIntent } from "$lib/components/notifications/openNotificationIntent";
  import { getNotificationNavigationIntent } from "$lib/components/ui/notificationNavigation";

  const authContext = useAuthContext();
  const queryClient = useQueryClient();

  const openNotification = async () => {
    const intent = getNotificationNavigationIntent(page.url);
    if (!intent) {
      await goto("/", { replaceState: true });
      return;
    }

    try {
      await openNotificationIntent({
        currentOrganizationId: authContext.orgId,
        intent,
        queryClient,
      });
    } catch (error) {
      captureException(error);
      toast.error(m.notifications_open_failed(), {
        description: m.common_feedback_please_try_again(),
      });
      await goto("/", { replaceState: true });
    }
  };

  onMount(() => {
    void openNotification();
  });
</script>

<svelte:head>
  <title>{m.notifications_opening_page_title()}</title>
</svelte:head>

<div
  class="flex min-h-48 items-center justify-center gap-2 text-muted-foreground"
  aria-live="polite"
>
  <LoaderCircle aria-hidden="true" class="size-5 animate-spin" />
  <span>{m.notifications_opening()}</span>
</div>
