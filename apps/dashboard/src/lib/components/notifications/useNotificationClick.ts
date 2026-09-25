import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/sveltekit";
import { useQueryClient } from "@tanstack/svelte-query";
import { toast } from "svelte-sonner";
import { useAuthContext } from "$lib/components/authGuard/context";
import { openNotificationIntent } from "$lib/components/notifications/openNotificationIntent";
import { getNotificationNavigationIntent } from "$lib/components/ui/notificationNavigation";

export const useNotificationClick = () => {
  const authContext = useAuthContext();
  const queryClient = useQueryClient();

  return (event: MouseEvent) => {
    const link = event.currentTarget;
    if (
      !(link instanceof HTMLAnchorElement) ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (link.target !== "" && link.target !== "_self") ||
      link.hasAttribute("download")
    ) {
      return;
    }

    const intent = getNotificationNavigationIntent(new URL(link.href));
    if (!intent || intent.organizationId !== authContext.orgId) return;

    event.preventDefault();
    void openNotificationIntent({
      currentOrganizationId: authContext.orgId,
      intent,
      queryClient,
      replaceState: false,
    }).catch((error) => {
      captureException(error);
      toast.error(m.notifications_open_failed(), {
        description: m.common_feedback_please_try_again(),
      });
    });
  };
};
