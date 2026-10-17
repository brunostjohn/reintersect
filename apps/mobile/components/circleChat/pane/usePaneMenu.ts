import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { NativeMenuItem } from "@/components/native/types";
import type { Post } from "@/components/posts/postContext";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { conversationPath, getConversationPermalink } from "@reintersect/effect/schema";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { Platform, Share } from "react-native";
import { messageContent } from "@/components/chat/model/rowContent";
import { isInCircle } from "@/components/posts/postContext";
import { usePublicLinkMenuItem } from "@/components/publicLinks/usePublicLinkMenuItem";
import { useMe } from "@/hooks/useMe";
import { captureMobileEvent } from "@/lib/analytics";
import { DASHBOARD_URL } from "@/lib/constants";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

interface PaneMenuOptions {
  readonly post: Post | undefined;
  readonly teamSlug: string;
  readonly publicSource: PublicLinkSource | undefined;
}

const when = (enabled: boolean, item: NativeMenuItem) => (enabled ? [item] : []);

export const usePaneMenu = ({ post, teamSlug, publicSource }: PaneMenuOptions) => {
  const zero = useZero();
  const router = useRouter();
  const { isAdminOrOwner } = useMe();
  const sharePublicly = usePublicLinkMenuItem(publicSource, "conversation_menu");

  if (post === undefined) return [];

  const link = getConversationPermalink({ origin: DASHBOARD_URL, postId: post.id, teamSlug });
  const following = post.subscribers?.notificationPreference === "following";
  const text = plainTextFromContent(messageContent(post.content));

  const engage = () => {
    if (isInCircle(post)) return;

    observeMutation(() =>
      zero.mutate(mutators.appConversation.engage({ postId: post.id, signal: "copy_link" })),
    );
  };

  const copyText = () =>
    void Clipboard.setStringAsync(text).then(
      () => {
        haptics.success();
        captureMobileEvent("conversation_text_copied", { source: "post" });
      },
      (error: unknown) => {
        captureException(error);
        showToast({ kind: "error", title: m.circles_copy_text_failed() });
      },
    );

  const copyLink = () =>
    void Clipboard.setStringAsync(link).then(
      () => {
        haptics.success();
        engage();
      },
      (error: unknown) => {
        captureException(error);
        showToast({ kind: "error", title: m.common_feedback_couldnt_copy_link() });
      },
    );

  const share = () =>
    void Share.share(Platform.OS === "ios" ? { url: link } : { message: link }).then(
      ({ action }) => {
        if (action === Share.sharedAction) engage();
      },
      captureException,
    );

  const invite = () =>
    router.push({
      pathname: "/settings/members",
      params: {
        invite: "true",
        landing: conversationPath({ postId: post.id, teamSlug }),
        circle: post.teamId,
      },
    });

  const toggleNotifications = () => {
    haptics.select();
    observeMutation(() =>
      zero.mutate(
        mutators.post.setNotificationPreference({
          id: createId(),
          postId: post.id,
          notificationPreference: following ? "muted" : "following",
        }),
      ),
    );
  };

  const sharing: ReadonlyArray<NativeMenuItem> = [
    ...when(!post.fromChat && text.trim() !== "", {
      label: m.circles_copy_text(),
      icon: "copy",
      onPress: copyText,
    }),
    { label: m.common_actions_copy_link(), icon: "link", onPress: copyLink },
    { label: m.common_actions_share_conversation(), icon: "share", onPress: share },
    ...(sharePublicly === null ? [] : [sharePublicly]),
    ...when(isAdminOrOwner, {
      label: m.common_labels_invite_people(),
      icon: "user-plus",
      onPress: invite,
    }),
  ];
  const notifications: ReadonlyArray<NativeMenuItem> = [
    {
      label: following
        ? m.circles_post_notifications_turn_off()
        : m.circles_post_notifications_follow(),
      icon: following ? "bell-off" : "bell",
      onPress: toggleNotifications,
    },
  ];

  return [sharing, notifications];
};
