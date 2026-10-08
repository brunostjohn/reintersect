import { m } from "@reintersect/copy/messages";
import { circlePath } from "@reintersect/effect/schema";
import { captureException } from "@sentry/react-native";
import { Platform, Share } from "react-native";
import { Clipboard } from "@/components/posts/PostHeader";
import { DASHBOARD_URL } from "@/lib/constants";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";

export const CIRCLE_COPY_LINK_LABEL = Clipboard
  ? m.common_actions_copy_link()
  : m.mobile_posts_postheader_share_link();

export const copyCircleLink = (slug: string) => {
  const url = `${DASHBOARD_URL}${circlePath({ teamSlug: slug })}`;
  if (!Clipboard) {
    void Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(captureException);
    return;
  }
  void Clipboard.setStringAsync(url)
    .then(haptics.success)
    .catch((error: unknown) => {
      captureException(error);
      showToast({ kind: "error", title: m.circles_actions_copy_link_failed() });
    });
};
