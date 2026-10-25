import type { ChatSurface } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators, queries } from "@reintersect/zero";
import { Array } from "effect";
import { analytics } from "$lib/analytics";
import { copyMessageLink } from "$lib/components/circleChat/chat/chatRowActions";
import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
import { createChatFollowUps } from "$lib/components/dms/followUps/followUpStore.svelte";
import { isJoinedCircleMember } from "$lib/components/dms/followUps/followUps";
import { createChatPromises } from "$lib/components/dms/promises/promiseStore.svelte";
import { reintersectClosedSince } from "$lib/components/dms/promises/promises";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { useCirclePermissions } from "$lib/hooks";
import { provideRosterMentions } from "$lib/mentions/rosterMentionScope.svelte";
import { commentEditKey } from "$lib/stores/editDrafts.svelte";
import { chatExtraMenuItems } from "./ChatSurfaceMenus.svelte";
import { useCircleChatReintersect } from "./circleReintersect.svelte";
import { circleSendArgs } from "./sendArgs";

export interface CircleChatSurfaceOptions {
  readonly teamId: () => string;
  readonly teamSlug: () => string;
  readonly postId: () => string | undefined;
}

export const createCircleChatSurface = ({
  teamId,
  teamSlug,
  postId,
}: CircleChatSurfaceOptions): ChatSurface => ({
  kind: "circle",
  get typingScope() {
    return { kind: "circle" as const, teamId: teamId() };
  },
  get reactionTeamId() {
    return teamId();
  },
  get integrationTarget() {
    return teamId() === ""
      ? undefined
      : { kind: "circle" as const, circleId: teamId(), conversationId: postId() };
  },
  get stagedTarget() {
    return { kind: "circle" as const, teamId: teamId(), postId: postId() };
  },
  quotes: true,
  editKey: commentEditKey,
  copyLink: ({ messageId }) => copyMessageLink({ teamSlug: teamSlug(), messageId }),
  deleteDescription: ({ author }) =>
    author.isViewer
      ? m.circle_chat_stream_delete_description_own()
      : m.circle_chat_stream_delete_description_other({ name: author.shortName }),
  useWritable: () => useCircleWritable(),
  usePermissions: () => {
    const writable = useCircleWritable();
    const permissions = useCirclePermissions(() => ({ slug: teamSlug() }));

    return {
      get canWrite() {
        return writable.current;
      },
      canEdit: ({ author }) => writable.current && author.isViewer,
      canDelete: ({ author }) =>
        writable.current && (author.isViewer || permissions.hasRole(["owner", "admin"])),
    };
  },
  useSend: ({ onServerFailure, onServerSettled, onFailure, quietFailure = false }) => {
    const send = useZeroMutation(() => ({
      mutator: mutators.circleChat.send,
      errorMessage: quietFailure ? undefined : m.circle_chat_composer_send_failed(),
      onError: (_failure, { id }) => onFailure?.(id),
      onServerFailure: (_failure, { id }) => onServerFailure?.(id),
      onServerSettled: (_outcome, { id }) => onServerSettled(id),
    }));

    return ({ id, content, createdAt, replyTo }) =>
      void send.mutate(
        circleSendArgs({
          teamId: teamId(),
          postId: postId(),
          id,
          createdAt,
          content,
          replyToMessageId: replyTo?.messageId,
        }),
      );
  },
  useEdit: ({ onSaved }) => {
    const edit = useZeroMutation(() => ({
      mutator: mutators.comment.edit,
      errorMessage: m.circle_chat_stream_edit_failed(),
      onSuccess: ({ id }) => onSaved(id),
    }));

    return ({ messageId, content, confirmedRemovedPollIds }) =>
      void edit.mutate({ id: messageId, content, confirmedRemovedPollIds });
  },
  useDelete: ({ onDeleted }) => {
    const remove = useZeroMutation(() => ({
      mutator: mutators.comment.delete,
      key: ({ id }) => id,
      errorMessage: m.circle_chat_stream_delete_failed(),
      onSuccess: ({ id }) => onDeleted(id),
    }));

    return {
      remove: (messageId) => void remove.mutate({ id: messageId }),
      get pending() {
        return remove.isPending;
      },
      isPendingFor: (messageId) => remove.isPendingFor(messageId),
    };
  },
  useReactions: () => {
    const create = useZeroMutation(() => ({ mutator: mutators.commentReaction.create }));
    const remove = useZeroMutation(() => ({ mutator: mutators.commentReaction.delete }));

    return {
      react: ({ message, emoji, source }) => {
        analytics.capture("comment_reaction_selected", {
          action: "add",
          comment_id: message.messageId,
          ...(message.conversation === null
            ? {}
            : { post_id: message.conversation.conversationId }),
          emoji,
          source,
        });
        void create.mutate({
          emoji,
          commentId: message.messageId,
          id: createId(),
          createdAt: Date.now(),
        });
      },
      unreact: ({ message, emoji }) => {
        analytics.capture("comment_reaction_selected", {
          action: "remove",
          comment_id: message.messageId,
          ...(message.conversation === null
            ? {}
            : { post_id: message.conversation.conversationId }),
          emoji,
          source: "reaction_chip",
        });
        void remove.mutate({ emoji, commentId: message.messageId });
      },
    };
  },
  provideMentions: () => provideRosterMentions(teamId),
  useReintersectMention: () => useCircleChatReintersect({ teamId, pane: postId() !== undefined }),
  usePromises: ({ now }) => {
    const closedSince = $derived(reintersectClosedSince(now()));

    const promisesQuery = useZeroQuery(() =>
      teamId() === "" ? undefined : queries.dmExtras.circlePromises({ teamId: teamId() }),
    );
    const closedQuery = useZeroQuery(() =>
      teamId() === ""
        ? undefined
        : queries.dmExtras.circlePromisesClosedByReintersect({
            teamId: teamId(),
            sinceMs: closedSince,
          }),
    );
    const datedClosed = $derived(
      Array.filter(closedQuery.current ?? [], ({ dueAt }) => dueAt !== null),
    );

    return createChatPromises({
      rows: () => promisesQuery.current,
      closedByReintersect: () => datedClosed,
      key: "chatMessageId",
    });
  },
  useFollowUps: () => {
    const followUpsQuery = useZeroQuery(() => queries.dmExtras.myFollowUps({}));
    const membershipQuery = useZeroQuery(() =>
      teamId() === "" ? undefined : queries.circleChat.membership({ teamId: teamId() }),
    );

    return createChatFollowUps({
      rows: () => followUpsQuery.current,
      key: "chatMessageId",
      messageKind: "circleChat",
      teamId,
      noteToSelf: () => false,
      allows: () => isJoinedCircleMember(membershipQuery.current),
    });
  },
  extraMenuItems: chatExtraMenuItems,
});
