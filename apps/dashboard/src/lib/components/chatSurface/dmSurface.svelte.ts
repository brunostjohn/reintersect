import type { ChatRowSelection, ChatSurface } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { getMessagePermalink } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { toast } from "svelte-sonner";
import { useAuthContext } from "$lib/components/authGuard/context";
import { isMemberMessage } from "$lib/components/dms/chatRows";
import { createChatFollowUps } from "$lib/components/dms/followUps/followUpStore.svelte";
import { createChatPromises } from "$lib/components/dms/promises/promiseStore.svelte";
import { reintersectClosedSince } from "$lib/components/dms/promises/promises";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { messageEditKey } from "$lib/stores/editDrafts.svelte";
import { chatExtraMenuItems } from "./ChatSurfaceMenus.svelte";
import { provideDmMentions } from "./dmMentions.svelte";
import { useDmReintersect } from "./dmReintersect.svelte";
import { directSendArgs } from "./sendArgs";

export interface DmChatSurfaceOptions {
  readonly partnerId: () => string;
  readonly writable: () => boolean;
  readonly extras: () => boolean;
  readonly selection?: ChatRowSelection;
}

export const createDmChatSurface = ({
  partnerId,
  writable,
  extras,
  selection,
}: DmChatSurfaceOptions): ChatSurface => ({
  kind: "direct",
  get typingScope() {
    return { kind: "message" as const, memberId: partnerId() };
  },
  reactionTeamId: null,
  get integrationTarget() {
    return { kind: "message" as const, memberId: partnerId() };
  },
  get stagedTarget() {
    return { kind: "direct" as const, toMemberId: partnerId() };
  },
  quotes: false,
  editKey: messageEditKey,
  copyLink: ({ messageId }) => {
    const link = getMessagePermalink({
      origin: window.location.origin,
      personId: partnerId(),
      messageId,
    });

    const copying = navigator.clipboard.writeText(link);
    void copying.catch(() => toast.error(m.common_feedback_couldnt_copy_link()));

    return copying;
  },
  deleteDescription: () => m.dms_chat_delete_description(),
  useWritable: () => ({
    get current() {
      return writable();
    },
  }),
  usePermissions: () => ({
    get canWrite() {
      return writable();
    },
    canEdit: ({ author }) => writable() && author.isViewer,
    canDelete: ({ author }) => writable() && author.isViewer,
  }),
  useSend: ({ onServerFailure, onServerSettled, onFailure, quietFailure = false }) => {
    const send = useZeroMutation(() => ({
      mutator: mutators.message.create,
      errorMessage: quietFailure ? undefined : m.dms_chat_send_failed(),
      onError: (_failure, { id }) => onFailure?.(id),
      onServerFailure: (_failure, { id }) => onServerFailure?.(id),
      onServerSettled: (_outcome, { id }) => onServerSettled(id),
    }));

    return ({ id, content, createdAt, replyTo }) =>
      void send.mutate(
        directSendArgs({
          toMemberId: partnerId(),
          id,
          createdAt,
          content,
          replyToMessageId: replyTo?.messageId,
        }),
      );
  },
  useEdit: ({ onSaved }) => {
    const edit = useZeroMutation(() => ({
      mutator: mutators.message.edit,
      errorMessage: m.dms_chat_edit_failed(),
      onSuccess: ({ id }) => onSaved(id),
    }));

    return ({ messageId, content }) => void edit.mutate({ id: messageId, content });
  },
  useDelete: ({ onDeleted }) => {
    const remove = useZeroMutation(() => ({
      mutator: mutators.message.delete,
      key: ({ id }) => id,
      errorMessage: m.dms_chat_delete_failed(),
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
    const create = useZeroMutation(() => ({ mutator: mutators.messageReaction.create }));
    const remove = useZeroMutation(() => ({ mutator: mutators.messageReaction.delete }));
    const removeAgent = useZeroMutation(() => ({
      mutator: mutators.messageReaction.deleteAgent,
      errorMessage: m.dm_extras_agent_reaction_remove_failed(),
    }));

    return {
      react: ({ message, emoji }) =>
        void create.mutate({
          emoji,
          messageId: message.messageId,
          id: createId(),
          createdAt: Date.now(),
        }),
      unreact: ({ message, emoji }) => void remove.mutate({ emoji, messageId: message.messageId }),
      removeAgent: ({ message, emoji }) =>
        void removeAgent.mutate({ emoji, messageId: message.messageId }),
    };
  },
  provideMentions: () => provideDmMentions(partnerId),
  useReintersectMention: () => useDmReintersect(partnerId),
  usePromises: ({ now }) => {
    const closedSince = $derived(reintersectClosedSince(now()));

    const promisesQuery = useZeroQuery(() =>
      extras() ? queries.dmExtras.pairPromises({ personId: partnerId() }) : undefined,
    );
    const closedQuery = useZeroQuery(() =>
      extras()
        ? queries.dmExtras.pairPromisesClosedByReintersect({
            personId: partnerId(),
            sinceMs: closedSince,
          })
        : undefined,
    );

    return createChatPromises({
      rows: () => promisesQuery.current,
      closedByReintersect: () => closedQuery.current,
      key: "dmMessageId",
    });
  },
  useFollowUps: () => {
    const auth = useAuthContext();
    const followUpsQuery = useZeroQuery(() =>
      extras() ? queries.dmExtras.myFollowUps({}) : undefined,
    );

    return createChatFollowUps({
      rows: () => followUpsQuery.current,
      key: "dmMessageId",
      messageKind: "dm",
      noteToSelf: () => partnerId() === auth.memberId,
      allows: (message) => extras() && isMemberMessage(message),
    });
  },
  selection,
  extraMenuItems: chatExtraMenuItems,
});
