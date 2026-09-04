import type { QueryClient } from "@tanstack/svelte-query";
import type { NotificationNavigationIntent } from "$lib/components/ui/notificationNavigation";
import { goto } from "$app/navigation";
import { analytics } from "$lib/analytics";
import { auth } from "$lib/authClient";

interface OpenNotificationIntentOptions {
  currentOrganizationId: string;
  intent: NotificationNavigationIntent;
  queryClient: QueryClient;
}

export const openNotificationIntent = async ({
  currentOrganizationId,
  intent,
  queryClient,
}: OpenNotificationIntentOptions) => {
  if (intent.organizationId !== currentOrganizationId) {
    await auth.organization.setActive({
      organizationId: intent.organizationId,
      fetchOptions: { throw: true },
    });
    await queryClient.refetchQueries({ queryKey: ["authContext"] });
  }

  await goto(intent.targetPath, { replaceState: true });
  analytics.capture("notification_opened", {
    notification_id: intent.notificationId,
    notification_type: intent.notificationType,
    channel: intent.channel,
  });
};
