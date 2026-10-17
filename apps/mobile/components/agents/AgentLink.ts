import { m } from "@reintersect/copy/messages";
import * as Sentry from "@sentry/react-native";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { DASHBOARD_URL } from "@/lib/constants";
import { redirectUrlToRoute } from "@/lib/routes";
import { showToast } from "@/lib/toast";

export const safeAgentLink = (href: string) => {
  try {
    const url = new URL(href, DASHBOARD_URL);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
};

export const useOpenAgentLink = () => {
  const router = useRouter();

  return guardMenuPress((href: string) => {
    const safe = safeAgentLink(href);
    if (!safe) return;
    const route = redirectUrlToRoute(safe);
    if (route) {
      router.push(route);
      return;
    }
    void WebBrowser.openBrowserAsync(safe).catch((error) => {
      Sentry.captureException(error);
      showToast({
        title: m.agents_panel_open_tab_failed(),
        detail: m.common_feedback_please_try_again(),
        kind: "error",
      });
    });
  });
};
