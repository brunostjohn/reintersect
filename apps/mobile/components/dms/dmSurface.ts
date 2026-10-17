import type { ChatSurface } from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { getMessagePermalink } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { isMemberMessage } from "@/components/chat/model/dmRows";
import { useCircleChatFlag } from "@/hooks/useCircleChatFlag";
import { DASHBOARD_URL } from "@/lib/constants";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { useDmExtraMenuItems, useDmReactions } from "./dmReactions";

const NOTHING_PENDING: ReadonlySet<string> = new Set();

export interface DmChatSurfaceOptions {
  readonly partnerId: string;
  readonly writable: boolean;
}

export const createDmChatSurface = ({ partnerId, writable }: DmChatSurfaceOptions): ChatSurface => {
  const ownMessage = (row: ChatMessageRow) =>
    writable && row.author.isViewer && isMemberMessage(row);
  const permissions = {
    canWrite: writable,
    canEdit: ownMessage,
    canDelete: ownMessage,
  };

  return {
    kind: "direct",
    typingScope: { kind: "message", memberId: partnerId },
    reactionTeamId: null,
    quotes: false,
    editKey: (messageId) => `message::${messageId}`,
    copyLink: ({ messageId }) =>
      void Clipboard.setStringAsync(
        getMessagePermalink({ origin: DASHBOARD_URL, personId: partnerId, messageId }),
      ).then(
        () => haptics.success(),
        (error: unknown) => {
          captureException(error);
          showToast({ kind: "error", title: m.common_feedback_couldnt_copy_link() });
        },
      ),
    deleteDescription: () => m.dms_chat_delete_description(),
    useWritable: () => ({ current: writable }),
    usePermissions: () => permissions,
    useSend: ({ onServerFailure, onServerSettled }) => {
      const zero = useZero();

      return ({ id, content, createdAt, replyTo }) =>
        void observeMutation(() =>
          zero.mutate(
            mutators.message.create({
              content,
              toMemberId: partnerId,
              id,
              createdAt,
              conversationId: createId(),
              reverseConversationId: createId(),
              replyToMessageId: replyTo?.messageId,
            }),
          ),
        ).confirmed.then((confirmed) => {
          if (!confirmed) {
            showToast({ kind: "error", title: m.dms_chat_send_failed() });
            onServerFailure(id);
          }
          onServerSettled(id);
        });
    },
    useEdit: ({ onSaved }) => {
      const zero = useZero();

      return ({ messageId, content }) =>
        void observeMutation(() =>
          zero.mutate(mutators.message.edit({ id: messageId, content })),
        ).confirmed.then((confirmed) => {
          if (confirmed) {
            onSaved(messageId);
            return;
          }
          showToast({ kind: "error", title: m.dms_chat_edit_failed() });
        });
    },
    useDelete: ({ onDeleted }) => {
      const zero = useZero();
      const [pending, setPending] = useState(NOTHING_PENDING);

      const remove = (messageId: string) => {
        setPending((current) => new Set([...current, messageId]));
        void observeMutation(() =>
          zero.mutate(mutators.message.delete({ id: messageId })),
        ).confirmed.then((confirmed) => {
          setPending((current) => new Set([...current].filter((id) => id !== messageId)));
          if (confirmed) {
            onDeleted(messageId);
            return;
          }
          showToast({ kind: "error", title: m.dms_chat_delete_failed() });
        });
      };

      return {
        remove,
        pending: pending.size > 0,
        isPendingFor: (messageId) => pending.has(messageId),
      };
    },
    useReactions: useDmReactions,
    useMentions: () => ({ kind: "direct", partnerId }),
    useReintersectMention: () => {
      const flag = useCircleChatFlag();
      const viewerId = useMyMemberId();

      return {
        surface: "dm",
        hidden: flag !== true || partnerId === viewerId,
        resolved: flag !== undefined,
      };
    },
    useExtraMenuItems: useDmExtraMenuItems,
  };
};
