import type { QueryClient } from "@tanstack/svelte-query";
import type { NotificationNavigationIntent } from "$lib/components/ui/notificationNavigation";
import { goto } from "$app/navigation";
import { analytics } from "$lib/analytics";
import { activateWorkspace } from "$lib/components/openInWorkspace/activateWorkspace";

interface OpenNotificationIntentOptions {
  currentOrganizationId: string;
  intent: NotificationNavigationIntent;
  queryClient: QueryClient;
  replaceState?: boolean;
}

export const openNotificationIntent = async ({
  currentOrganizationId,
  intent,
  queryClient,
  replaceState = true,
}: OpenNotificationIntentOptions) => {
  if (intent.organizationId !== currentOrganizationId) {
    await activateWorkspace({
      currentOrganizationId,
      organizationId: intent.organizationId,
      queryClient,
    });
  }

  await goto(intent.targetPath, { replaceState });
  analytics.capture("notification_opened", {
    notification_id: intent.notificationId,
    notification_type: intent.notificationType,
    channel: intent.channel,
  });
};
