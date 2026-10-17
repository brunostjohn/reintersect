import type { ConversationType } from "@reintersect/database/browser";
import type { MutatorResult } from "@reintersect/database/zero";
import type { ReadStateFacts } from "@/components/agents/agentConversationMeta";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { AGENT_CAPABILITIES, NotificationKeys } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import * as Clipboard from "expo-clipboard";
import { Alert, Platform } from "react-native";
import { conversationHasUnread } from "@/components/agents/agentConversationMeta";
import { useCopyConversation } from "@/hooks/agents/useCopyConversation";
import { confirmDestructive } from "@/lib/confirm";
import { DASHBOARD_URL } from "@/lib/constants";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

export const CAN_PROMPT_RENAME = Platform.OS === "ios";

export interface ActionConversation extends ReadStateFacts {
  id: string;
  title: string | null;
  mutes?: unknown;
  archivedAt?: number | null;
  conversationType?: ConversationType;
}

const showFailure = (title: string) =>
  showToast({ title, detail: m.common_feedback_please_try_again(), kind: "error" });

const settle = (mutation: MutatorResult, failure: string) =>
  observeMutation(() => mutation).confirmed.then((confirmed) => {
    if (!confirmed) showFailure(failure);
    return confirmed;
  });

interface AgentConversationActionsOptions {
  onDeleted?: () => void;
  confirmArchive?: boolean;
}

export const useAgentConversationActions = (
  conversation: ActionConversation,
  { onDeleted, confirmArchive = false }: AgentConversationActionsOptions = {},
) => {
  const zero = useZero();
  const copier = useCopyConversation(conversation.id);
  const isRead = !conversationHasUnread(conversation, false);
  const isMuted = !!conversation.mutes;
  const isArchived = conversation.archivedAt != null;
  const canToggleRead = (conversation.lastRespondedAt ?? 0) > 0;
  const canMakeCopy = AGENT_CAPABILITIES[conversation.conversationType ?? "reintersect"].copy;

  const rename = () =>
    Alert.prompt(
      m.common_actions_rename(),
      undefined,
      [
        { text: m.common_actions_cancel(), style: "cancel" },
        {
          text: m.common_actions_save(),
          isPreferred: true,
          onPress: (value?: string) => {
            const title = value?.trim();
            if (!title) return;
            void settle(
              zero.mutate(mutators.ai.conversationTitle({ id: conversation.id, title })),
              m.agents_panel_rename_tab_failed(),
            );
          },
        },
      ],
      "plain-text",
      conversation.title ?? "",
    );

  const toggleRead = () => {
    if (!isRead) {
      void settle(
        zero.mutate(
          mutators.ai.markConversationRead({
            conversationId: conversation.id,
            readStateId: createId(),
            lastReadAt: Date.now(),
          }),
        ),
        m.agents_list_error_title(),
      );
      runMutation(
        zero.mutate(
          mutators.notifications.markReadByReadKey({
            readKey: NotificationKeys.agentConversation(conversation.id),
          }),
        ),
        { silent: true },
      );
      return;
    }
    void settle(
      zero.mutate(
        mutators.ai.markConversationUnread({
          conversationId: conversation.id,
          readStateId: createId(),
        }),
      ),
      m.agents_list_error_title(),
    );
  };

  const toggleMute = () =>
    void settle(
      zero.mutate(
        isMuted
          ? mutators.ai.unmuteConversation({ conversationId: conversation.id })
          : mutators.ai.muteConversation({ conversationId: conversation.id, muteId: createId() }),
      ),
      m.agents_list_error_title(),
    );

  const archive = () =>
    void settle(
      zero.mutate(mutators.ai.archiveConversation({ id: conversation.id })),
      m.agents_archive_failed(),
    ).then((archived) => {
      if (archived && confirmArchive)
        showToast({ title: m.agents_archived_toast(), kind: "success" });
    });

  const unarchive = () =>
    void settle(
      zero.mutate(mutators.ai.unarchiveConversation({ id: conversation.id })),
      m.agents_unarchive_failed(),
    );

  const remove = () =>
    confirmDestructive({
      title: m.common_actions_delete_conversation(),
      message: m.agents_delete_description(),
      confirmLabel: m.common_actions_delete(),
      onConfirm: () => {
        void settle(
          zero.mutate(mutators.ai.deleteConversation({ id: conversation.id })),
          m.agents_list_error_title(),
        );
        onDeleted?.();
      },
    });

  const copyLink = () =>
    void Clipboard.setStringAsync(`${DASHBOARD_URL}/agents/${conversation.id}`).then(
      () => haptics.success(),
      () => showFailure(m.common_feedback_couldnt_copy_link()),
    );

  return {
    isRead,
    isMuted,
    isArchived,
    canToggleRead,
    canMakeCopy,
    rename,
    toggleRead,
    toggleMute,
    archive,
    unarchive,
    remove,
    copyLink,
    makeCopy: copier.copy,
  };
};
