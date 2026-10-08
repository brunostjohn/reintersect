import { unregisterPushToken } from "@/hooks/usePushNotifications";
import { clearMobileAnalyticsContext } from "@/lib/analytics";
import { auth } from "@/lib/auth";
import { resetAnalytics } from "@/lib/posthog";

export const signOutEverywhere = async (): Promise<void> => {
  await unregisterPushToken();

  await auth.signOut({
    fetchOptions: {
      throw: true,
    },
  });

  clearMobileAnalyticsContext();
  resetAnalytics();
};
