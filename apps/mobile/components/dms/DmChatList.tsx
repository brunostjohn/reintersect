import type { ReactNode } from "react";
import type { ChatRowInfo } from "@/components/chat/ChatList";
import type { ChatSurface } from "@/components/chat/model/surface";
import type { ChatMessageRow, ChatRow } from "@/components/chat/model/types";
import type { ChatRowState } from "@/components/chat/rows/chatRowStore";
import type { ChatRowSlots } from "@/components/chat/rows/types";
import type { ChatRowSizeInput } from "@/components/chat/useChatRowEstimates";
import type { DmMoveFlow } from "@/components/dms/move/useDmMoveFlow";
import type { DmMessage } from "./types";
import type { DmJumpChannel } from "./useDmJump";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array, Duration, Option, pipe } from "effect";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BLOCK_ROW_TYPE, holdsIntegrationBlock } from "@/components/blocks/host/rowHost";
import { useDmCallActions } from "@/components/calls/dm/useDmCallActions";
import { useNow } from "@/components/calls/useNow";
import { ChatMessageInteractive } from "@/components/chat/actions/ChatMessageInteractive";
import { useChatMessageEditSheet } from "@/components/chat/actions/useChatMessageEditSheet";
import { ChatList } from "@/components/chat/ChatList";
import { ChatExtrasProvider } from "@/components/chat/extras/ChatExtrasProvider";
import { chatExtrasRowInputs } from "@/components/chat/extras/chatExtrasRowInputs";
import { useDmChatExtras } from "@/components/chat/extras/useChatExtras";
import { chatRowSize } from "@/components/chat/model/chatRowSize";
import { dmChatRow } from "@/components/chat/model/dmRows";
import { isAppMessage } from "@/components/chat/model/dmSources";
import { ChatRowCell } from "@/components/chat/rows/ChatRowCell";
import { ChatTypingSlot } from "@/components/chat/rows/ChatTypingSlot";
import { createChatRowStore } from "@/components/chat/rows/chatRowStore";
import { chatRowLookupInputs } from "@/components/chat/rows/rowInputs";
import { moveRowWrappers } from "@/components/dms/move/moveRows";
import { RowUpgradesProvider } from "@/components/lists/rowUpgrades";
import { useDmReadState } from "@/hooks/dm/useDmReadState";
import { useMyMemberId } from "@/lib/member";
import { showToast } from "@/lib/toast";
import { DmChatError } from "./DmChatError";
import { useDmChatWindow } from "./useDmChatWindow";
import { useDmFlash } from "./useDmFlash";
import { useDmJumpBinding } from "./useDmJump";
import { useDmRowCallbacks } from "./useDmRowCallbacks";
import { useDmRowLookups } from "./useDmRowLookups";
import { useDmMoveAnswers, useDmSystemCallbacks } from "./useDmSystemActions";

const NOW_TICK_MS = Duration.toMillis(Duration.minutes(1));

const messageKind = (message: DmMessage) => {
  if (holdsIntegrationBlock(message.content)) return BLOCK_ROW_TYPE;

  return isAppMessage(message) ? "message" : message.kind;
};

export interface DmChatListProps {
  readonly partnerId: string;
  readonly partnerName: string;
  readonly writable: boolean;
  readonly extras: boolean;
  readonly surface: ChatSurface;
  readonly move: DmMoveFlow;
  readonly jump: DmJumpChannel;
  readonly permalinkId: string | null;
  readonly replyTargetId: string | null;
  readonly onReply: (row: ChatMessageRow) => void;
  readonly topInset: number;
  readonly bottomInset: number;
}

export const DmChatList = ({
  partnerId,
  partnerName,
  writable,
  extras,
  surface,
  move,
  jump,
  permalinkId,
  replyTargetId,
  onReply,
  topInset,
  bottomInset,
}: DmChatListProps) => {
  const viewerId = useMyMemberId();
  const now = useNow(NOW_TICK_MS);
  const rowCache = useMemo(() => new WeakMap<DmMessage, ChatRow>(), []);
  const [calm, setCalm] = useState(true);
  const flash = useDmFlash(permalinkId);
  const moves = useDmMoveAnswers();
  const calls = useDmCallActions(partnerId);
  const onEdit = useChatMessageEditSheet({ surface, webPath: () => `/people/${partnerId}` });

  const window = useDmChatWindow({
    partnerId,
    permalinkId,
    onLanded: flash.onLanded,
    onReachedEnd: () => read.markLatestRead(),
  });

  const read = useDmReadState({
    partnerId,
    rows: window.rows,
    complete: window.startProven,
    permalinked: permalinkId !== null,
    atEnd: window.isAtEnd,
  });

  const rowOf = (message: DmMessage) => {
    const cached = rowCache.get(message);
    if (cached !== undefined) return cached;

    const row = dmChatRow(message, { viewerId });
    rowCache.set(message, row);

    return row;
  };

  const neighbourOf = (previous: DmMessage | undefined) => {
    if (previous !== undefined) return rowOf(previous);

    return window.startProven ? undefined : null;
  };

  const jumpToMessage = (messageId: string) => {
    flash.expect(messageId, "navigation");
    window.scrollToKey(messageId);
  };

  useDmJumpBinding(jump, jumpToMessage);

  const rows = Array.map(window.rows, rowOf);
  const chatExtras = useDmChatExtras({ partnerId, extras, now, onJumpToMessage: jumpToMessage });
  const lookups = useDmRowLookups({
    partnerId,
    rows,
    canAnswerMove: extras && writable && partnerId !== viewerId,
    resolvingMoves: moves.resolvingMoves,
    startingCall: calls.starting,
  });
  const system = useDmSystemCallbacks({
    calls,
    plannedCall: lookups.plannedCall,
    onAnswerMove: moves.onAnswerMove,
  });
  const callbacks = useDmRowCallbacks({ surface, onJumpToMessage: jumpToMessage, system });
  const selectable = moveRowWrappers({ move, messages: window.rows, rowOf });

  const latestAgentMessageId = pipe(
    Array.findLast(window.rows, ({ kind }) => kind === "agent"),
    Option.map(({ id }) => id),
    Option.getOrNull,
  );
  const { firstUnreadKey } = read;
  const { status, missingKey, startProven } = window;

  useEffect(() => {
    if (missingKey !== null) showToast({ kind: "error", title: m.dms_permalink_not_found() });
  }, [missingKey]);

  const handlers = useRef({ onReply, onEdit });

  useLayoutEffect(() => {
    handlers.current = { onReply, onEdit };
  });

  const pickableRows = move.active ? window.rows : null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the move state and, while moving, the rows change what each wrapped row renders, so they must re-create the wrapper
  const wrapMessage = useCallback(
    (row: ChatMessageRow, node: ReactNode) =>
      moveRowWrappers({ move, messages: window.rows, rowOf }).message(
        row,
        <ChatMessageInteractive
          row={row}
          surface={surface}
          onReply={(target) => handlers.current.onReply(target)}
          onEdit={(target) => handlers.current.onEdit(target)}
        >
          {node}
        </ChatMessageInteractive>,
      ),
    [surface, move.active, move.selection, pickableRows],
  );
  const slots = useMemo(
    (): ChatRowSlots => ({ renderExtras: chatExtras.renderExtras, wrapMessage }),
    [chatExtras.renderExtras, wrapMessage],
  );
  const movingCount = move.active ? window.rows.length : 0;
  const rowState = useMemo(
    (): ChatRowState => ({
      callbacks,
      lookups,
      slots,
      replyTargetId,
      flash: flash.flash,
      firstUnreadKey,
      inputsOf: (row) => [
        surface,
        movingCount,
        ...(row.kind === "message"
          ? [move.selection.isSelectable(row), move.selection.isSelected(row.messageId)]
          : []),
        ...chatRowLookupInputs(row, lookups),
        ...chatExtrasRowInputs(chatExtras.extraData, row),
      ],
    }),
    [
      callbacks,
      lookups,
      slots,
      replyTargetId,
      flash.flash,
      firstUnreadKey,
      surface,
      movingCount,
      move.selection,
      chatExtras.extraData,
    ],
  );
  const [rowStore] = useState(() => createChatRowStore(rowState));
  const listState = useMemo(
    () => ({ moving: move.active, startProven }),
    [move.active, startProven],
  );

  useLayoutEffect(() => rowStore.set(rowState), [rowStore, rowState]);

  const renderRow = (message: DmMessage, { previous }: ChatRowInfo<DmMessage>) => {
    const row = rowOf(message);
    const view = (
      <ChatRowCell
        row={row}
        previous={neighbourOf(previous)}
        listKey={message.id}
        isFirstUnread={false}
        store={rowStore}
      />
    );

    return row.kind === "message" ? view : selectable.skipped(message.id, view);
  };

  const estimateRow = ({ row: message, previous, width }: ChatRowSizeInput<DmMessage>) => {
    const row = rowOf(message);

    return chatRowSize({
      row,
      previous: neighbourOf(previous),
      firstUnread: firstUnreadKey === message.id,
      width,
      extras: chatExtrasRowInputs(chatExtras.extraData, row).length > 0,
    });
  };

  return (
    <ChatExtrasProvider extras={chatExtras}>
      <RowUpgradesProvider ready={status === "ready" && window.landing === null && calm}>
        <ChatList
          window={window}
          scope={partnerId}
          surface={surface}
          renderRow={renderRow}
          typeOf={messageKind}
          estimateOf={estimateRow}
          testID="dmThreadList"
          topInset={topInset}
          bottomInset={bottomInset}
          extraData={listState}
          onCalmChange={setCalm}
          placeholder={status === "error" ? <DmChatError onRetry={window.retry} /> : null}
          empty={
            <Text className="px-4 py-10 text-center font-sans text-[13px] text-muted-foreground">
              {partnerName ? m.dms_chat_empty({ name: partnerName }) : m.dms_chat_empty_unnamed()}
            </Text>
          }
          footer={
            <ChatTypingSlot
              scope={surface.typingScope}
              latestAgentMessageId={latestAgentMessageId}
              shown={window.rows.length > 0}
            />
          }
        />
      </RowUpgradesProvider>
    </ChatExtrasProvider>
  );
};
