import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import * as WebBrowser from "expo-web-browser";
import { previewPageUrl } from "@/lib/agents/previews/previewLink";
import { DASHBOARD_URL } from "@/lib/constants";
import { showToast } from "@/lib/toast";

interface OpenPreviewOptions {
  readonly hostname: string;
  readonly path: string;
}

export const previewUrlFor = ({ hostname, path }: OpenPreviewOptions) =>
  previewPageUrl({ hostname, path, dashboard: new URL(DASHBOARD_URL) });

export const openPreviewPage = (url: string) =>
  void WebBrowser.openBrowserAsync(url).catch((error: unknown) => {
    captureException(error);
    showToast({
      kind: "error",
      title: m.agents_panel_browser_navigate_failed(),
      detail: m.common_feedback_please_try_again(),
    });
  });
