import type { TeamNotificationMode } from "@reintersect/zero/mutations";
import type { JSONContent } from "@tiptap/core";
import type { ConversationLinkRow } from "@/components/circleChat/pane/paneLinks";
import type { NativeMenuItem } from "@/components/native/types";
import type { ConversationNotifications } from "./conversationRowMenuItems";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { conversationPath, getConversationPermalink } from "@reintersect/effect/schema";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { Array, Option } from "effect";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { startTransition, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Platform, Share } from "react-native";
import { conversationPublicLinkSource } from "@/components/circleChat/pane/paneLinks";
import { runReportedMutation } from "@/components/circlesAll/reportedMutation";
import { usePublicLinkMenuItem } from "@/components/publicLinks/usePublicLinkMenuItem";
import { useMe } from "@/hooks/useMe";
import { captureMobileEvent } from "@/lib/analytics";
import { DASHBOARD_URL } from "@/lib/constants";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";
import { type CopyTextState, conversationRowMenuItems } from "./conversationRowMenuItems";

type LinkPost = NonNullable<ConversationLinkRow["post"]>;

export interface ConversationMenuRow extends ConversationLinkRow {
  readonly post?:
    | (LinkPost & { readonly fromChat: boolean; readonly content: unknown })
    | undefined;
}

interface ConversationRowMenuOptions {
  readonly teamSlug: string;
  readonly circleMode: TeamNotificationMode | undefined;
  readonly rows: ReadonlyArray<ConversationMenuRow>;
}

export interface ArmedRowMenu {
  readonly sharePublicly: NativeMenuItem | null;
  readonly notifications: ConversationNotifications | null;
}

const copyTextState = (content: JSONContent): CopyTextState =>
  (content.content?.length ?? 0) > 0 ? "enabled" : "disabled";

const writeClipboard = (text: string, onCopied: () => void, failure: string) =>
  void Clipboard.setStringAsync(text).then(onCopied, (error: unknown) => {
    captureException(error);
    showToast({ kind: "error", title: failure });
  });

export const useConversationRowMenu = ({
  teamSlug,
  circleMode,
  rows,
}: ConversationRowMenuOptions) => {
  const z = useZero();
  const router = useRouter();
  const { isAdminOrOwner } = useMe();
  const [armingId, setArmingId] = useState<string | null>(null);
  const armed = Option.getOrUndefined(Array.findFirst(rows, ({ id }) => id === armingId));
  const [subscriber, details] = useQuery(
    armed !== undefined && queries.posts.isSubscribed({ postId: armed.id }),
  );
  const sharePublicly = usePublicLinkMenuItem(
    armed === undefined ? undefined : conversationPublicLinkSource(armed),
    "conversation_row_menu",
  );

  const armedId = armed?.id ?? null;
  const latestShare = useRef(sharePublicly);
  const shareLabel = sharePublicly?.label;
  const shareIcon = sharePublicly?.icon;
  const shareItem = useMemo(
    (): NativeMenuItem | null =>
      shareLabel === undefined
        ? null
        : { label: shareLabel, icon: shareIcon, onPress: () => latestShare.current?.onPress?.() },
    [shareLabel, shareIcon],
  );
  const preference =
    details.type === "complete" ? (subscriber?.notificationPreference ?? "default") : null;
  const notifications = useMemo(
    () => (preference === null ? null : { preference, circleMode }),
    [preference, circleMode],
  );
  const armedMenu = useMemo(
    () => (armedId === null ? null : { sharePublicly: shareItem, notifications }),
    [armedId, shareItem, notifications],
  );

  useLayoutEffect(() => {
    latestShare.current = sharePublicly;
  });

  const itemsFor = useCallback(
    (row: ConversationMenuRow, extras: ArmedRowMenu | null) => {
      const postId = row.id;
      const content =
        row.post?.fromChat === false ? (row.post.content as JSONContent | null) : null;
      const url = getConversationPermalink({ origin: DASHBOARD_URL, postId, teamSlug });

      return conversationRowMenuItems({
        copyText: content === null ? "hidden" : copyTextState(content),
        canInvite: isAdminOrOwner,
        sharePublicly: extras?.sharePublicly ?? null,
        notifications: extras?.notifications ?? null,
        onCopyText: () =>
          writeClipboard(
            content === null ? "" : plainTextFromContent(content),
            () => captureMobileEvent("conversation_text_copied", { source: "post" }),
            m.circles_copy_text_failed(),
          ),
        onCopyLink: () =>
          writeClipboard(url, () => haptics.success(), m.common_feedback_couldnt_copy_link()),
        onShare: () =>
          void Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(
            captureException,
          ),
        onInvite: () =>
          router.push({
            pathname: "/settings/members",
            params: {
              invite: "true",
              landing: conversationPath({ postId, teamSlug }),
              circle: row.teamId,
            },
          }),
        onToggleNotifications: (receiving) =>
          runReportedMutation(
            () =>
              z.mutate(
                mutators.post.setNotificationPreference({
                  postId,
                  id: createId(),
                  notificationPreference: receiving ? "muted" : "following",
                }),
              ),
            m.errors_post_notifications_update_failed(),
          ),
      });
    },
    [isAdminOrOwner, router, teamSlug, z],
  );

  const arm = useCallback((postId: string) => startTransition(() => setArmingId(postId)), []);

  return { arm, armedId, armedMenu, itemsFor };
};
