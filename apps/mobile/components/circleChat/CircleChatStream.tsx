import type { CircleChatStreamRow } from "@reintersect/zero";
import type { ReactNode } from "react";
import type { ChatRowInfo } from "@/components/chat/ChatList";
import type { ChatSurface } from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowSlots } from "@/components/chat/rows/types";
import type { ChatRowSizeInput } from "@/components/chat/useChatRowEstimates";
import type { useCircleChatMachine } from "@/components/circleChat/machine/useCircleChatMachine";
import type { CircleChatConversationSource } from "@/lib/analytics";
import type { useCircleChatStream } from "./useCircleChatStream";
import { m } from "@reintersect/copy/messages";
import { chatMessagePath } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BLOCK_ROW_TYPE, holdsIntegrationBlock } from "@/components/blocks/host/rowHost";
import { ChatMessageInteractive } from "@/components/chat/actions/ChatMessageInteractive";
import { useChatMessageEditSheet } from "@/components/chat/actions/useChatMessageEditSheet";
import { ChatList } from "@/components/chat/ChatList";
import { ChatExtrasProvider } from "@/components/chat/extras/ChatExtrasProvider";
import { chatExtrasRowInputs } from "@/components/chat/extras/chatExtrasRowInputs";
import { useCircleChatExtras } from "@/components/chat/extras/useChatExtras";
import { chatRowSize } from "@/components/chat/model/chatRowSize";
import { ChatTypingSlot } from "@/components/chat/rows/ChatTypingSlot";
import { createChatRowStore } from "@/components/chat/rows/chatRowStore";
import { RowUpgradesProvider } from "@/components/lists/rowUpgrades";
import { circleChatRowState, renderCircleChatEntry } from "./CircleChatEntry";
import { latestAgentMessageId } from "./circleStreamRows";
import { useMessagePublicLinks } from "./useMessagePublicLinks";

export interface CircleChatStreamProps {
  readonly teamId: string;
  readonly teamSlug: string;
  readonly surface: ChatSurface;
  readonly stream: ReturnType<typeof useCircleChatStream>;
  readonly machine: Pick<ReturnType<typeof useCircleChatMachine>, "slots" | "extraData">;
  readonly callbacks: ChatRowCallbacks;
  readonly replyTargetId: string | null;
  readonly onReply: (row: ChatMessageRow) => void;
  readonly onOpenConversation: (postId: string, from: CircleChatConversationSource) => void;
  readonly topInset: number;
  readonly bottomInset: number;
}

const entryKind = ({ kind, message }: CircleChatStreamRow) =>
  kind === "message" && holdsIntegrationBlock(message?.content) ? BLOCK_ROW_TYPE : kind;

export const CircleChatStream = ({
  teamId,
  teamSlug,
  surface,
  stream,
  machine,
  callbacks,
  replyTargetId,
  onReply,
  onOpenConversation,
  topInset,
  bottomInset,
}: CircleChatStreamProps) => {
  const { chatWindow, flash, rows, marks } = stream;
  const lookups = useMessagePublicLinks(teamId);
  const extras = useCircleChatExtras({
    teamId,
    corrections: true,
    onJumpToMessage: chatWindow.scrollToKey,
  });
  const onEdit = useChatMessageEditSheet({
    surface,
    webPath: ({ messageId }) => chatMessagePath({ teamSlug, messageId }),
  });
  const handlers = useRef({ onReply, onEdit, onOpenConversation });
  const [calm, setCalm] = useState(true);

  useLayoutEffect(() => {
    handlers.current = { onReply, onEdit, onOpenConversation };
  });

  const wrapMessage = useCallback(
    (message: ChatMessageRow, node: ReactNode) => (
      <ChatMessageInteractive
        row={message}
        surface={surface}
        onReply={(row) => handlers.current.onReply(row)}
        onEdit={(row) => handlers.current.onEdit(row)}
        onOpenConversation={({ conversation }) => {
          if (conversation === null) return;

          handlers.current.onOpenConversation(conversation.conversationId, "message_action");
        }}
      >
        {node}
      </ChatMessageInteractive>
    ),
    [surface],
  );
  const slots = useMemo(
    (): ChatRowSlots => ({ ...machine.slots, renderExtras: extras.renderExtras, wrapMessage }),
    [machine.slots, extras.renderExtras, wrapMessage],
  );
  const { dismissedHints } = machine.extraData;
  const rowState = useMemo(
    () =>
      circleChatRowState({
        callbacks,
        replyTargetId,
        flash,
        marks,
        lookups,
        slots,
        extras: extras.extraData,
        dismissedHints,
        surface,
      }),
    [
      callbacks,
      replyTargetId,
      flash,
      marks,
      lookups,
      slots,
      extras.extraData,
      dismissedHints,
      surface,
    ],
  );
  const [rowStore] = useState(() => createChatRowStore(rowState));

  useLayoutEffect(() => rowStore.set(rowState), [rowStore, rowState]);

  const renderRow = (entry: CircleChatStreamRow, info: ChatRowInfo<CircleChatStreamRow>) =>
    renderCircleChatEntry({ entry, info, rows, store: rowStore });

  const estimateRow = ({
    row: entry,
    previous,
    isFirstUnread,
    width,
  }: ChatRowSizeInput<CircleChatStreamRow>) => {
    const row = rows.rowOf(entry);
    if (row === null) return 0;

    return chatRowSize({
      row,
      previous: rows.neighbourOf(previous),
      firstUnread: isFirstUnread,
      width,
      extras: chatExtrasRowInputs(extras.extraData, row).length > 0,
      hint: row.kind === "message" && row.hint !== null && !dismissedHints.includes(row.messageId),
    });
  };

  return (
    <ChatExtrasProvider extras={extras}>
      <RowUpgradesProvider
        ready={chatWindow.status === "ready" && chatWindow.landing === null && calm}
      >
        <ChatList
          testID="circleChatList"
          window={chatWindow}
          scope={teamId}
          surface={surface}
          renderRow={renderRow}
          typeOf={entryKind}
          estimateOf={estimateRow}
          extraData={rows}
          onCalmChange={setCalm}
          topInset={topInset}
          bottomInset={bottomInset}
          footer={
            <ChatTypingSlot
              scope={surface.typingScope}
              latestAgentMessageId={latestAgentMessageId(chatWindow.rows)}
              shown={chatWindow.rows.length > 0}
            />
          }
          empty={
            <Text className="px-4 py-10 text-center text-[13px] text-muted-foreground">
              {m.circle_chat_stream_empty()}
            </Text>
          }
        />
      </RowUpgradesProvider>
    </ChatExtrasProvider>
  );
};
