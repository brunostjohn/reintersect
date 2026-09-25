<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { captureException } from "@sentry/sveltekit";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { openNotificationIntent } from "$lib/components/notifications/openNotificationIntent";
  import { getNotificationNavigationMessage } from "$lib/components/ui/notificationNavigation";

  const authContext = useAuthContext();
  const queryClient = useQueryClient();

  onMount(() => {
    const { serviceWorker } = navigator;
    if (!serviceWorker) return;

    const onMessage = (event: MessageEvent) => {
      const intent = getNotificationNavigationMessage(event.data);
      if (!intent) return;

      void openNotificationIntent({
        currentOrganizationId: authContext.orgId,
        intent,
        queryClient,
      }).catch((error) => {
        captureException(error);
        toast.error(m.notifications_open_failed(), {
          description: m.common_feedback_please_try_again(),
        });
      });
    };

    serviceWorker.addEventListener("message", onMessage);

    return () => serviceWorker.removeEventListener("message", onMessage);
  });
</script>
