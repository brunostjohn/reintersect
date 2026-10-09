import type { PublicLinkShareEventProperties } from "@/lib/analytics";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import * as Clipboard from "expo-clipboard";
import { Platform, Share } from "react-native";
import { captureMobileEvent } from "@/lib/analytics";
import { showToast } from "@/lib/toast";

export interface PublicLinkActionOptions {
  readonly url: string;
  readonly event: PublicLinkShareEventProperties;
}

export const copyPublicLink = ({ url, event }: PublicLinkActionOptions) =>
  Clipboard.setStringAsync(url).then(
    () => {
      captureMobileEvent("public_link_copied", event);

      return true;
    },
    (error: unknown) => {
      captureException(error);
      showToast({ kind: "error", title: m.common_feedback_couldnt_copy_link() });

      return false;
    },
  );

export const sharePublicLink = ({ url, event }: PublicLinkActionOptions) =>
  Share.share(Platform.OS === "ios" ? { url } : { message: url }).then(
    ({ action }) => {
      if (action === Share.sharedAction) captureMobileEvent("public_link_shared", event);
    },
    (error: unknown) => {
      captureException(error);
      showToast({ kind: "error", title: m.common_feedback_couldnt_share_link() });
    },
  );
