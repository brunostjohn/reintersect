<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { captureException } from "@sentry/sveltekit";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { openNotificationIntent } from "$lib/components/notifications/openNotificationIntent";
  import { getNotificationNavigationIntent } from "$lib/components/ui/notificationNavigation";

  const AGENT_CONVERSATION_TARGET = /^\/agents\/([^/?#]+)/;
  const CIRCLE_POST_TARGET = /^\/circles\/[^/?#]+\/conversation\/([^/?#]+)/;

  const authContext = useAuthContext();
  const queryClient = useQueryClient();

  const openNotification = async () => {
    const intent = getNotificationNavigationIntent(page.url);
    if (!intent) {
      await goto("/", { replaceState: true });
      return;
    }

    analytics.capture("notification_opened", {
      channel: "in_app",
      conversation_id: AGENT_CONVERSATION_TARGET.exec(intent.targetPath)?.[1],
      post_id: CIRCLE_POST_TARGET.exec(intent.targetPath)?.[1],
    });

    try {
      await openNotificationIntent({
        currentOrganizationId: authContext.orgId,
        intent,
        queryClient,
      });
    } catch (error) {
      captureException(error);
      toast.error("Failed to open notification.", { description: "Please try again." });
      await goto("/", { replaceState: true });
    }
  };

  onMount(() => {
    void openNotification();
  });
</script>

<svelte:head>
  <title>Opening notification...</title>
</svelte:head>

<div
  class="flex min-h-48 items-center justify-center gap-2 text-muted-foreground"
  aria-live="polite"
>
  <LoaderCircle aria-hidden="true" class="size-5 animate-spin" />
  <span>Opening notification...</span>
</div>
