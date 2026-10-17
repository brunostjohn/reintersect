import type { JSONContent } from "@tiptap/core";
import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { formatReplyPermalinkHash } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import * as Haptics from "expo-haptics";
import { Platform, Share } from "react-native";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { useEditContentSheet } from "@/components/EditContentSheet";
import { usePostDecision } from "@/components/posts/PostDecisionProvider";
import { usePostExecute } from "@/components/posts/PostExecuteSheet";
import { Clipboard } from "@/components/posts/PostHeader";
import { usePost } from "@/components/posts/postContext";
import { confirmDestructive } from "@/lib/confirm";
import { DASHBOARD_URL } from "@/lib/constants";
import { useMyMemberId } from "@/lib/member";
import { runMutation } from "@/lib/runMutation";

export interface CommentMenuTarget {
  id: string;
  authorId: string;
  agentAuthored: boolean;
  triggeredByMemberId: string | null;
  content: unknown;
  rootReplyId: string;
  muted: boolean;
  onReply: () => void;
  onShowReactions?: () => void;
}

const replyPermalink = (webPath: string, target: CommentMenuTarget) =>
  `${DASHBOARD_URL}${webPath}${formatReplyPermalinkHash({
    parentReplyId: target.rootReplyId === target.id ? undefined : target.rootReplyId,
    replyId: target.id,
  })}`;

const copyLink = (url: string) => {
  Clipboard?.setStringAsync(url)
    .then(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success))
    .catch(captureException);
};

const shareLink = (url: string) => {
  Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(captureException);
};

const group = (items: NativeContextMenuItem[]): NativeContextMenuItem[] =>
  items.length === 0 ? [] : [{ inline: true, label: "", submenu: items }];

const when = (enabled: boolean, item: NativeContextMenuItem) => (enabled ? [item] : []);

const whenGiven = (
  action: (() => void) | undefined,
  item: Omit<NativeContextMenuItem, "onPress">,
) => (action === undefined ? [] : [{ ...item, onPress: action }]);

export const useCommentMenuItems = () => {
  const z = useZero();
  const editSheet = useEditContentSheet();
  const { post } = usePost();
  const myMemberId = useMyMemberId();
  const execute = usePostExecute();
  const decision = usePostDecision();
  const writable = useCircleWritable();
  const [circles] = useQuery(queries.circles.myCircles());
  const circleRole = circles.find((row) => row.teamId === post.teamId)?.role;
  const circleAdmin = circleRole === "owner" || circleRole === "admin";
  const webPath = post.team ? `/circles/${post.team.slug}/conversation/${post.id}` : undefined;

  const editReply = (target: CommentMenuTarget, path: string) =>
    editSheet.present({
      content: target.content as JSONContent,
      heading: m.circles_reply_edit(),
      onSave: async ({ content }) => {
        const { client, server } = z.mutate(mutators.comment.edit({ content, id: target.id }));
        const clientResult = await client;
        if (clientResult.type === "error") throw new Error(clientResult.error.message);
        const serverResult = await server;
        if (serverResult.type === "error") throw new Error(serverResult.error.message);
      },
      placeholder: m.mobile_posts_replymenu_edit_reply(),
      webPath: path,
    });

  const toggleMute = (target: CommentMenuTarget) =>
    runMutation(
      z.mutate(
        mutators.comment.setNotificationMute({
          commentId: target.rootReplyId,
          id: createId(),
          notificationsMuted: !target.muted,
        }),
      ),
    );

  const confirmDelete = (target: CommentMenuTarget) =>
    confirmDestructive({
      confirmLabel: m.common_actions_delete(),
      message: m.mobile_posts_replymenu_this_permanently_removes_the_reply(),
      onConfirm: () => {
        runMutation(z.mutate(mutators.comment.delete({ id: target.id })));
      },
      title: m.mobile_posts_replymenu_delete_reply(),
    });

  const canDelete = (target: CommentMenuTarget) =>
    writable &&
    (circleAdmin ||
      (target.agentAuthored
        ? target.triggeredByMemberId === myMemberId
        : target.authorId === myMemberId));

  return (target: CommentMenuTarget) => {
    const canEdit = writable && target.authorId === myMemberId && !target.agentAuthored;
    const link = webPath === undefined ? "" : replyPermalink(webPath, target);

    const primary = [
      ...when(canEdit && webPath !== undefined, {
        label: m.circles_reply_edit(),
        icon: "pencil",
        onPress: () => editReply(target, webPath ?? ""),
      }),
      ...when(writable, {
        label:
          target.rootReplyId === target.id
            ? m.common_actions_reply()
            : m.circles_reply_to_this_thread(),
        icon: "reply",
        onPress: target.onReply,
      }),
      ...whenGiven(target.onShowReactions, {
        label: m.mobile_chat_message_reactions(),
        icon: "users",
      }),
      ...when(link !== "" && Clipboard !== null, {
        label: m.common_actions_copy_link(),
        icon: "link",
        onPress: () => copyLink(link),
      }),
      ...when(link !== "", {
        label: m.circles_reply_share(),
        icon: "share",
        onPress: () => shareLink(link),
      }),
    ];

    const agentActions = [
      ...when(decision.available, {
        label: decision.decided ? m.circles_reply_update_decision() : m.circles_reply_resolve(),
        icon: "gavel",
        disabled: decision.running,
        onPress: () => decision.resolveWithReply(target.id),
      }),
      ...when(execute.available, {
        label: m.circles_reply_execute(),
        icon: "bot",
        onPress: () => execute.open({ source: "reply_menu", focusReplyId: target.id }),
      }),
    ];

    const notifications: NativeContextMenuItem[] = [
      {
        label: target.muted
          ? m.common_actions_unmute_notifications()
          : m.common_actions_mute_notifications(),
        icon: target.muted ? "bell" : "bell-off",
        onPress: () => toggleMute(target),
      },
    ];

    const destructive = when(canDelete(target), {
      destructive: true,
      label: m.circles_reply_delete(),
      icon: "trash",
      onPress: () => confirmDelete(target),
    });

    return [
      ...group(primary),
      ...group(agentActions),
      ...group(notifications),
      ...group(destructive),
    ];
  };
};
