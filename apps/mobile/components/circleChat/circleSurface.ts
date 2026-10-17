import type { ChatSurface, ChatSurfacePermissions } from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { getChatMessagePermalink } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { teamHead } from "@reintersect/zero/helpers";
import { captureException } from "@sentry/react-native";
import * as Clipboard from "expo-clipboard";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useChatExtraMenuItems } from "@/components/chat/extras/chatExtrasContext";
import { sendTimeAfter } from "@/components/chat/model/sendClock";
import {
  useCircleConnectionState,
  useCircleWritable,
} from "@/components/connect/circleConnectionContext";
import { captureMobileEvent } from "@/lib/analytics";
import { DASHBOARD_URL } from "@/lib/constants";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

export interface CircleChatSurfaceOptions {
  readonly teamId: string;
  readonly teamSlug: string;
  readonly postId?: string;
}

const NO_PENDING: ReadonlySet<string> = new Set();

const copyMessageLink = (url: string) =>
  void Clipboard.setStringAsync(url).then(
    () => haptics.success(),
    (error: unknown) => {
      captureException(error);
      showToast({ kind: "error", title: m.common_feedback_couldnt_copy_link() });
    },
  );

const conversationOf = ({ conversation }: ChatMessageRow) =>
  conversation === null ? {} : { post_id: conversation.conversationId };

const useLatest = <T>(value: T) => {
  const latest = useRef(value);

  useLayoutEffect(() => {
    latest.current = value;
  });

  return latest;
};

export const createCircleChatSurface = ({
  teamId,
  teamSlug,
  postId,
}: CircleChatSurfaceOptions): ChatSurface => ({
  kind: "circle",
  typingScope: { kind: "circle", teamId },
  reactionTeamId: teamId,
  quotes: true,
  editKey: (messageId) => `comment::${messageId}`,
  copyLink: ({ messageId }) =>
    copyMessageLink(getChatMessagePermalink({ origin: DASHBOARD_URL, teamSlug, messageId })),
  deleteDescription: ({ author }) =>
    author.isViewer
      ? m.circle_chat_stream_delete_description_own()
      : m.circle_chat_stream_delete_description_other({ name: author.shortName }),
  useWritable: () => ({ current: useCircleWritable() }),
  usePermissions: () => {
    const writable = useCircleWritable();
    const [member] = useQuery(queries.circles.meMember({ teamSlug }));
    const manages = member?.role === "owner" || member?.role === "admin";

    return useMemo(
      (): ChatSurfacePermissions => ({
        canWrite: writable,
        canEdit: ({ author }) => writable && author.isViewer,
        canDelete: ({ author }) => writable && (author.isViewer || manages),
      }),
      [writable, manages],
    );
  },
  useSend: (lifecycle) => {
    const zero = useZero();
    const latest = useLatest(lifecycle);
    const [membership] = useQuery(queries.circleChat.membership({ teamId }));
    const stream = useLatest(membership?.team);

    return ({ id, content, createdAt, replyTo }) => {
      const head = stream.current === undefined ? undefined : teamHead(stream.current);
      const sentAt = sendTimeAfter({
        at: createdAt,
        after: [head?.latestStreamEntryId, head?.latestActivityId],
      });
      const outcome = observeMutation(() =>
        zero.mutate(
          mutators.circleChat.send({
            teamId,
            id,
            eventId: createUlid(sentAt),
            createdAt: sentAt,
            content,
            replyToMessageId: replyTo?.messageId,
            ...(postId === undefined ? {} : { postId, postSubscriberId: createId() }),
          }),
        ),
      );

      void outcome.confirmed.then((confirmed) => {
        if (confirmed) {
          latest.current.onServerSettled(id);
          return;
        }

        showToast({ kind: "error", title: m.circle_chat_composer_send_failed() });
        latest.current.onServerFailure(id);
      });
    };
  },
  useEdit: (lifecycle) => {
    const zero = useZero();
    const latest = useLatest(lifecycle);

    return ({ messageId, content, confirmedRemovedPollIds }) => {
      const outcome = observeMutation(() =>
        zero.mutate(mutators.comment.edit({ id: messageId, content, confirmedRemovedPollIds })),
      );

      void outcome.confirmed.then((confirmed) => {
        if (confirmed) {
          latest.current.onSaved(messageId);
          return;
        }

        showToast({ kind: "error", title: m.circle_chat_stream_edit_failed() });
      });
    };
  },
  useDelete: (lifecycle) => {
    const zero = useZero();
    const latest = useLatest(lifecycle);
    const [pendingIds, setPendingIds] = useState(NO_PENDING);

    const remove = (messageId: string) => {
      setPendingIds((current) => new Set([...current, messageId]));
      const outcome = observeMutation(() =>
        zero.mutate(mutators.comment.delete({ id: messageId })),
      );

      void outcome.confirmed.then((confirmed) => {
        setPendingIds((current) => new Set([...current].filter((id) => id !== messageId)));
        if (confirmed) {
          latest.current.onDeleted(messageId);
          return;
        }

        showToast({ kind: "error", title: m.circle_chat_stream_delete_failed() });
      });
    };

    return {
      remove,
      pending: pendingIds.size > 0,
      isPendingFor: (messageId) => pendingIds.has(messageId),
    };
  },
  useReactions: () => {
    const zero = useZero();

    return {
      react: ({ message, emoji, source }) => {
        captureMobileEvent("comment_reaction_selected", {
          action: "add",
          comment_id: message.messageId,
          ...conversationOf(message),
          target_circle_id: teamId,
          emoji,
          source,
        });
        observeMutation(() =>
          zero.mutate(
            mutators.commentReaction.create({
              emoji,
              commentId: message.messageId,
              id: createId(),
              createdAt: Date.now(),
            }),
          ),
        );
      },
      unreact: ({ message, emoji }) => {
        captureMobileEvent("comment_reaction_selected", {
          action: "remove",
          comment_id: message.messageId,
          ...conversationOf(message),
          target_circle_id: teamId,
          emoji,
          source: "reaction_chip",
        });
        observeMutation(() =>
          zero.mutate(mutators.commentReaction.delete({ emoji, commentId: message.messageId })),
        );
      },
    };
  },
  useMentions: () => ({ kind: "circle", teamId }),
  useReintersectMention: () => {
    const { complete, identity } = useCircleConnectionState();

    return {
      surface: postId === undefined ? "circle_chat" : "circle_chat_pane",
      hidden: !complete || identity?.live === true,
      resolved: complete,
    };
  },
  useExtraMenuItems: useChatExtraMenuItems,
});
