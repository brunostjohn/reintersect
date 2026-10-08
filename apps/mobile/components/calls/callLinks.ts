import type { RecapPane } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { callRecapPath, getPublicCallRecapPermalink } from "@reintersect/effect/schema";
import { captureException } from "@sentry/react-native";
import { Platform, Share } from "react-native";
import { Clipboard } from "@/components/posts/PostHeader";
import { DASHBOARD_URL, dev } from "@/lib/constants";
import { showToast } from "@/lib/toast";

const DEV_SHARE_URL = "http://localhost:5178";

const resolveShareUrl = () => {
  const stage = process.env.EXPO_PUBLIC_APP_STAGE ?? process.env.EXPO_APP_STAGE;

  if (dev) return process.env.EXPO_PUBLIC_SHARE_URL ?? DEV_SHARE_URL;
  if (stage === "production") return "https://shared.reintersect.com";

  return `https://${stage}.shared-internal.corp.reintersect.com`;
};

export const SHARE_URL = resolveShareUrl();

export interface CallLocation {
  callId: string;
  postId: string;
  teamSlug: string;
}

export interface WebRecapUrlOptions extends CallLocation {
  pane?: RecapPane;
}

export const webRecapUrl = ({ pane, ...location }: WebRecapUrlOptions) =>
  new URL(
    callRecapPath({ ...location, pane: pane === "transcript" ? "transcript" : null }),
    DASHBOARD_URL,
  ).toString();

export const guestCallUrl = (shareToken: string) =>
  new URL(`/call/${shareToken}`, DASHBOARD_URL).toString();

export const publicRecapUrl = (token: string) =>
  getPublicCallRecapPermalink({ origin: SHARE_URL, token });

export const copyCallLink = async (url: string) => {
  if (Clipboard) {
    try {
      await Clipboard.setStringAsync(url);
      showToast({ kind: "success", title: m.common_status_link_copied() });
      return true;
    } catch (error) {
      captureException(error);
      showToast({ kind: "error", title: m.calls_copy_link_failed() });
      return false;
    }
  }

  try {
    await Share.share(Platform.OS === "ios" ? { url } : { message: url });
    return true;
  } catch (error) {
    captureException(error);
    return false;
  }
};
