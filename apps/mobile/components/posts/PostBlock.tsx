import type { PublicLinkEntry, PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { JSONContent } from "@tiptap/core";
import type { LayoutChangeEvent } from "react-native";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import {
  buildDocFromText,
  plainTextFromContent,
  textDocument,
  trimJsonContent,
} from "@reintersect/tiptap/isomorphic";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { cn } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { Platform, Share, View } from "react-native";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { useEditContentSheet } from "@/components/EditContentSheet";
import { ConversationNudge } from "@/components/nudges/ConversationNudge";
import { useConversationNudges } from "@/components/nudges/useConversationNudges";
import {
  conversationTitle,
  isBlankDocument,
  MACHINE_TITLE_TONE,
} from "@/components/posts/conversationText";
import { DecisionPanel } from "@/components/posts/DecisionPanel";
import { FlashHighlight } from "@/components/posts/FlashHighlight";
import { PostActionBar } from "@/components/posts/PostActionBar";
import { PostActivityHeader } from "@/components/posts/PostActivityHeader";
import { PostAgentRuns } from "@/components/posts/PostAgentRuns";
import { PostBody } from "@/components/posts/PostBody";
import { PostCallsSection } from "@/components/posts/PostCallsSection";
import { buildPostMenuItems, Clipboard, PostHeader } from "@/components/posts/PostHeader";
import { PostResources } from "@/components/posts/PostResources";
import { usePost } from "@/components/posts/postContext";
import { usePublicLinkMenuItem } from "@/components/publicLinks/usePublicLinkMenuItem";
import { useMe } from "@/hooks/useMe";
import { usePostActivityRead } from "@/hooks/usePostActivityRead";
import { confirmDestructive } from "@/lib/confirm";
import { DASHBOARD_URL } from "@/lib/constants";
import { runMutation } from "@/lib/runMutation";

export interface PostMenuPublicLink {
  source: PublicLinkSource;
  entry: Extract<PublicLinkEntry, "post_menu" | "feed_menu">;
}

export interface PostMenuSource {
  postId: string;
  teamSlug: string | undefined;
  title: JSONContent | null | undefined;
  content?: JSONContent | null;
  isSubscribed: boolean;
  isMine: boolean;
  isUnread?: boolean;
  currentActivityId?: string | null;
  withSubscription?: boolean;
  publicLink?: PostMenuPublicLink;
  onDeleted?: () => void;
}

export const usePostMenu = ({
  postId,
  teamSlug,
  title,
  content,
  isSubscribed,
  isMine,
  isUnread = false,
  currentActivityId,
  withSubscription = true,
  publicLink,
  onDeleted,
}: PostMenuSource) => {
  const z = useZero();
  const router = useRouter();
  const editSheet = useEditContentSheet();
  const { isAdminOrOwner } = useMe();
  const sharePublicly = usePublicLinkMenuItem(publicLink?.source, publicLink?.entry ?? "post_menu");
  const [circles] = useQuery(queries.circles.myCircles());
  const circle = circles.find((row) => row.team?.slug === teamSlug);
  const circleRole = circle?.role;
  const circleAdmin = circleRole === "owner" || circleRole === "admin";
  const writable = useCircleWritable();

  const openEdit = () => {
    if (content == null || teamSlug === undefined) return;
    editSheet.present({
      content,
      heading: m.mobile_posts_postblock_edit_conversation_title(),
      onSave: async ({ content: nextContent, title: nextTitle }) => {
        const titleDoc = trimJsonContent(buildDocFromText(nextTitle));
        const { client, server } = z.mutate(
          mutators.post.edit({ content: nextContent, id: postId, title: titleDoc }),
        );
        const clientResult = await client;
        if (clientResult.type === "error") throw new Error(clientResult.error.message);
        const serverResult = await server;
        if (serverResult.type === "error") throw new Error(serverResult.error.message);
      },
      placeholder: m.mobile_posts_postblock_edit_conversation(),
      title: plainTextFromContent(title),
      webPath: `/circles/${teamSlug}/conversation/${postId}`,
    });
  };

  const conversationUrl = `${DASHBOARD_URL}/circles/${teamSlug}/conversation/${postId}`;

  const shareLink = () => {
    if (teamSlug === undefined) return;
    Share.share(
      Platform.OS === "ios" ? { url: conversationUrl } : { message: conversationUrl },
    ).catch((error: unknown) => {
      captureException(error);
    });
  };

  const copyLink = () => {
    if (teamSlug === undefined) return;
    Clipboard?.setStringAsync(conversationUrl)
      .then(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success))
      .catch(captureException);
  };

  const toggleSubscription = () => {
    runMutation(
      z.mutate(
        mutators.post.setNotificationPreference({
          postId,
          id: createId(),
          notificationPreference: isSubscribed ? "muted" : "following",
        }),
      ),
    );
  };

  const toggleRead = () => {
    if (isUnread) {
      if (!currentActivityId) return;
      runMutation(
        z.mutate(
          mutators.post.clearUnreadActivity({
            id: createId(),
            postId,
            throughActivityId: currentActivityId,
          }),
        ),
      );
      return;
    }
    runMutation(z.mutate(mutators.post.markUnreadActivity({ id: createId(), postId })));
  };

  const confirmDelete = () => {
    if (!teamSlug) return;
    confirmDestructive({
      confirmLabel: m.common_actions_delete(),
      message: m.mobile_posts_postblock_this_permanently_removes_the_conversation(),
      onConfirm: () => {
        runMutation(z.mutate(mutators.post.delete({ postId, teamSlug })));
        onDeleted?.();
      },
      title: m.mobile_posts_postblock_delete_conversation(),
    });
  };

  return buildPostMenuItems({
    canCopyLink: teamSlug !== undefined,
    canDelete: writable && (isMine || circleAdmin) && teamSlug !== undefined,
    canInvite: isAdminOrOwner,
    canToggleRead: !isUnread || Boolean(currentActivityId),
    canToggleSubscription: withSubscription,
    canEdit: writable && isMine && content != null && teamSlug !== undefined,
    isSubscribed,
    isUnread,
    sharePublicly,
    onCopyLink: copyLink,
    onDelete: confirmDelete,
    onEdit: openEdit,
    onInvite: () =>
      router.push({
        pathname: "/settings/members",
        params: {
          invite: "true",
          ...(teamSlug === undefined
            ? {}
            : { landing: `/circles/${teamSlug}/conversation/${postId}` }),
          ...(circle?.team ? { circle: circle.team.id } : {}),
        },
      }),
    onShare: shareLink,
    onToggleSubscription: toggleSubscription,
    onToggleRead: toggleRead,
  });
};

export interface PostBlockProps {
  decisionId?: string;
  onDecisionLayout?: (event: LayoutChangeEvent) => void;
  revealCallId?: string;
  onCallRevealOffset?: (offsetY: number) => void;
  bodyFlash?: number;
  onBodyLayout?: (event: LayoutChangeEvent) => void;
}

export const PostBlock = ({
  decisionId,
  onDecisionLayout,
  revealCallId,
  onCallRevealOffset,
  bodyFlash = 0,
  onBodyLayout,
}: PostBlockProps = {}) => {
  const { post } = usePost();
  const nudges = useConversationNudges();
  usePostActivityRead(post.id, post.feedEvent?.activitySortPath);
  const title = conversationTitle(post);
  const byMachine = title.origin === "machine";

  return (
    <View testID="postBlock" className="gap-6 pt-4 pb-3">
      <PostHeader />
      <View
        testID="postTitle"
        className="px-4"
        accessible={byMachine}
        accessibilityHint={byMachine ? m.circle_chat_machine_written() : undefined}
      >
        <TiptapContent
          content={
            title.origin === "person" ? (post.title as JSONContent) : textDocument(title.text)
          }
          textClassName={cn(
            "font-semibold text-2xl tracking-[-0.6px]",
            byMachine && MACHINE_TITLE_TONE,
          )}
        />
      </View>
      <DecisionPanel
        highlighted={decisionId !== undefined && post.currentDecision?.id === decisionId}
        onLayout={onDecisionLayout}
      />
      <ConversationNudge nudges={nudges} kind="decide" />
      {isBlankDocument(post.content) ? null : (
        <FlashHighlight flash={bodyFlash} onLayout={onBodyLayout}>
          <PostBody />
        </FlashHighlight>
      )}
      <PostAgentRuns />
      <PostResources />
      <PostCallsSection revealCallId={revealCallId} onRevealOffset={onCallRevealOffset} />
      <ConversationNudge nudges={nudges} kind="execute" />
      <PostActionBar />
      <View className="mx-4 h-px bg-border" />
      <PostActivityHeader />
    </View>
  );
};
