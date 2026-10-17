import type { CircleChatPaneEventRow } from "@reintersect/zero";
import type { ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";
import type { ChatRowInfo } from "@/components/chat/ChatList";
import type { ChatSurface } from "@/components/chat/model/surface";
import type { ChatRowSizeInput } from "@/components/chat/useChatRowEstimates";
import type { ChatWindow } from "@/hooks/chat/types";
import type { PaneRowState } from "./paneRowStore";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useCallback, useLayoutEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { clamp, useDerivedValue } from "react-native-reanimated";
import { BLOCK_ROW_TYPE, holdsIntegrationBlock } from "@/components/blocks/host/rowHost";
import { ChatList } from "@/components/chat/ChatList";
import { chatExtrasRowInputs } from "@/components/chat/extras/chatExtrasRowInputs";
import { chatMessageSize } from "@/components/chat/model/chatRowSize";
import { CHAT_SIZE } from "@/components/chat/model/chatSize";
import { ChatTypingSlot } from "@/components/chat/rows/ChatTypingSlot";
import { ListError } from "@/components/ListError";
import { RowUpgradesProvider } from "@/components/lists/rowUpgrades";
import { CHAT_HEADER_BLUR_DEPTH } from "@/components/native/scrollEdge";
import { PaneEventRow } from "./PaneEventRow";
import { PaneOpening } from "./PaneOpening";
import { PaneHeaderContext } from "./paneContext";
import { PANE_START_SLOT } from "./paneLayout";
import { latestPaneAgentMessageId } from "./paneMessages";
import { paneRowLayout } from "./paneRowLayout";
import { createPaneRowStore } from "./paneRowStore";
import { paneEdgeNeighbour, paneEventView, paneRowKey } from "./paneTimeline";

type PaneEvent = CircleChatPaneEventRow;

const paneRowType = (event: PaneEvent) =>
  holdsIntegrationBlock(event.reply?.content) ? BLOCK_ROW_TYPE : paneEventView(event);

export interface PaneEventListProps {
  window: ChatWindow<PaneEvent>;
  rowState: PaneRowState;
  header: ReactNode;
  preview: ReactNode;
  firstKey: string | null;
  surface: ChatSurface;
  scrollOffset: SharedValue<number>;
  topInset: number;
  bottomInset: number;
}

export const PaneEventList = ({
  window,
  rowState,
  header,
  preview,
  firstKey,
  surface,
  scrollOffset,
  topInset,
  bottomInset,
}: PaneEventListProps) => {
  const headInset = topInset + PANE_START_SLOT;
  const { headPresent } = rowState;
  const [calm, setCalm] = useState(true);
  const [rowStore] = useState(() => createPaneRowStore(rowState));
  const edgeDepth = useDerivedValue(() => {
    const offset = scrollOffset.get();

    return Number.isNaN(offset) ? 0 : clamp(offset / CHAT_HEADER_BLUR_DEPTH, 0, 1);
  });

  useLayoutEffect(() => rowStore.set(rowState), [rowStore, rowState]);

  const renderRow = (event: PaneEvent, { previous, next }: ChatRowInfo<PaneEvent>) => (
    <PaneEventRow event={event} previous={previous} next={next} store={rowStore} />
  );

  const estimateRow = ({ row: event, previous, next, width }: ChatRowSizeInput<PaneEvent>) => {
    const layout = paneRowLayout({
      event,
      previous: paneEdgeNeighbour({ neighbour: previous, known: headPresent }),
      next: paneEdgeNeighbour({ neighbour: next, known: rowState.endProven }),
      history: rowState.history,
      opening: rowState.opening,
      messageOf: rowState.messageOf,
    });
    const { message } = layout;
    if (message === null || layout.first || layout.before.length + layout.after.length > 0) {
      return undefined;
    }

    return (
      (layout.startsDay ? CHAT_SIZE.divider : 0) +
      chatMessageSize({
        row: message,
        grouped: layout.grouped,
        width,
        extras: chatExtrasRowInputs(rowState.extras, message).length > 0,
        hint: message.hint !== null && !rowState.dismissedHints.includes(message.messageId),
      })
    );
  };

  const typeOf = useCallback(
    (event: PaneEvent) => (paneRowKey(event) === firstKey ? "head" : paneRowType(event)),
    [firstKey],
  );

  if (window.status === "error") {
    return (
      <ScrollView
        contentContainerStyle={{ paddingTop: headInset, paddingBottom: bottomInset }}
        testID="paneEventsFailed"
      >
        {header}
        <ListError
          message={m.circle_chat_pane_events_failed()}
          action={{ label: m.common_actions_try_again(), onPress: window.retry }}
        />
      </ScrollView>
    );
  }

  return (
    <PaneHeaderContext.Provider value={header}>
      <RowUpgradesProvider ready={window.status === "ready" && window.landing === null && calm}>
        <ChatList
          testID="paneEventList"
          window={window}
          scope={rowState.postId}
          renderRow={renderRow}
          typeOf={typeOf}
          estimateOf={estimateRow}
          onCalmChange={setCalm}
          topInset={topInset}
          bottomInset={bottomInset}
          surface={surface}
          scrollOffset={scrollOffset}
          depth={edgeDepth}
          startSlot={PANE_START_SLOT}
          startShown={headPresent}
          alignStart={headPresent}
          jumpButton={false}
          footer={
            <ChatTypingSlot
              scope={surface.typingScope}
              latestAgentMessageId={latestPaneAgentMessageId(window.rows)}
              shown={window.rows.length > 0}
            />
          }
          placeholder={<View style={{ paddingTop: headInset }}>{preview}</View>}
          empty={
            <View testID="paneEmpty">
              {header}
              {rowState.opening === null ? (
                <Text className="px-6 py-10 text-center text-[13px] text-muted-foreground">
                  {m.circle_chat_pane_empty()}
                </Text>
              ) : (
                <PaneOpening opening={rowState.opening} />
              )}
            </View>
          }
        />
      </RowUpgradesProvider>
    </PaneHeaderContext.Provider>
  );
};
