import type { RecapPane } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { callRecapPath, getPublicCallRecapPermalink } from "@reintersect/effect/schema";
import { captureException } from "@sentry/react-native";
import { Platform, Share } from "react-native";
import { Clipboard } from "@/components/posts/PostHeader";
import { DASHBOARD_URL, SHARE_URL } from "@/lib/constants";
import { showToast } from "@/lib/toast";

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
