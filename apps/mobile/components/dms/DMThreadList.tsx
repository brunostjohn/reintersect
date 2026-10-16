import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { ChatMessage } from "@/components/dms/dmContext";
import { m } from "@reintersect/copy/messages";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useRouter } from "expo-router";
import { ChevronDown } from "lucide-react-native";
import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { BLOCK_ROW_TYPE, holdsIntegrationBlock } from "@/components/blocks/host/rowHost";
import { RowLivenessContext, useRowLiveness } from "@/components/blocks/host/rowLiveness";
import { MessageGroup } from "@/components/dms/MessageGroup";
import { GlassSurface } from "@/components/GlassButton";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { Icon } from "@/components/native/Icon";

const LATEST_MIN_DISTANCE = 50;
const PINNED_DISTANCE = 80;
const LATEST_BUTTON_GAP = 20;
const MESSAGE_ROW_TYPE = "message";

const messageRowType = (message: ChatMessage) =>
  holdsIntegrationBlock(message.content) ? BLOCK_ROW_TYPE : MESSAGE_ROW_TYPE;

export interface DMThreadListProps {
  messages: ChatMessage[];
  messageId: string | undefined;
  partnerId: string;
  firstUnreadMessageId: string | null;
  targetIndex: number | undefined;
  loadingOlder: boolean;
  loadingNewer: boolean;
  onStartReached: () => void;
  onEndReached: () => void;
  topInset: number;
  bottomInset: number;
}

export const DMThreadList = ({
  messages,
  messageId,
  partnerId,
  firstUnreadMessageId,
  targetIndex,
  loadingOlder,
  loadingNewer,
  onStartReached,
  onEndReached,
  topInset,
  bottomInset,
}: DMThreadListProps) => {
  const router = useRouter();
  const listRef = useRef<FlashListRef<ChatMessage>>(null);
  const targetScrolled = useRef<string | null>(null);
  const targetKey = `${partnerId}:${messageId}`;
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const pinnedToLatest = useRef(messageId === undefined);
  const anchoredLatestId = useRef<string>(undefined);
  const latestId = messages[messages.length - 1]?.id;
  const { liveness, viewabilityConfigCallbackPairs } = useRowLiveness<ChatMessage>(
    messageId ?? "recent",
  );

  const userScrolling = useRef(false);

  const keepLatestVisible = (animated: boolean) => {
    if (!pinnedToLatest.current) return;
    listRef.current?.scrollToEnd({ animated });
    setAwayFromBottom(false);
  };

  const measureFromLatest = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distance = contentSize.height - contentOffset.y - layoutMeasurement.height;
    pinnedToLatest.current = distance <= PINNED_DISTANCE;
    setAwayFromBottom(distance > Math.max(LATEST_MIN_DISTANCE, layoutMeasurement.height / 2));
  };

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (userScrolling.current) measureFromLatest(event);
  };

  const settleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    userScrolling.current = false;
    measureFromLatest(event);
  };

  const returnToLatest = () => {
    setAwayFromBottom(false);
    pinnedToLatest.current = true;
    if (messageId === undefined) {
      listRef.current?.scrollToEnd({ animated: true });
      return;
    }
    router.setParams({ messageId: undefined });
  };

  return (
    <View className="flex-1">
      <RowLivenessContext value={liveness}>
        <FlashList
          testID="dmThreadList"
          ref={listRef}
          key={messageId ?? "recent"}
          data={messages}
          keyExtractor={(message) => message.id}
          getItemType={messageRowType}
          viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs}
          extraData={firstUnreadMessageId}
          renderItem={({ item, index }) => (
            <MessageGroup
              message={item}
              olderMessage={messages[index - 1]}
              newerMessage={messages[index + 1]}
              showNewDivider={item.id === firstUnreadMessageId}
              highlighted={item.id === messageId}
            />
          )}
          maintainVisibleContentPosition={{
            autoscrollToBottomThreshold: 0.2,
            startRenderingFromBottom: !messageId,
          }}
          onStartReached={onStartReached}
          onStartReachedThreshold={0.85}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.85}
          onContentSizeChange={() => {
            if (anchoredLatestId.current !== latestId) {
              anchoredLatestId.current = latestId;
              keepLatestVisible(false);
            }
            if (targetIndex === undefined || targetScrolled.current === targetKey) return;
            listRef.current?.scrollToIndex({
              animated: false,
              index: targetIndex,
              viewPosition: 0.5,
            });
            targetScrolled.current = targetKey;
            setAwayFromBottom(targetIndex < messages.length - 1);
          }}
          onScroll={handleScroll}
          onScrollBeginDrag={() => {
            userScrolling.current = true;
          }}
          onScrollEndDrag={settleScroll}
          onMomentumScrollBegin={() => {
            userScrolling.current = true;
          }}
          onMomentumScrollEnd={settleScroll}
          onLayout={() => keepLatestVisible(true)}
          scrollEventThrottle={32}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: bottomInset + 8, paddingTop: topInset }}
          scrollIndicatorInsets={{ bottom: bottomInset, top: topInset }}
          ListHeaderComponent={loadingOlder ? <ListFooterSpinner /> : null}
          ListFooterComponent={loadingNewer ? <ListFooterSpinner /> : null}
        />
      </RowLivenessContext>
      {awayFromBottom ? (
        <View
          pointerEvents="box-none"
          className="absolute right-4"
          style={{ bottom: bottomInset + LATEST_BUTTON_GAP }}
        >
          <GlassSurface radius={22}>
            <Pressable
              testID="dmReturnToLatest"
              accessibilityRole="button"
              accessibilityLabel={m.ui_scroll_button_latest()}
              onPress={returnToLatest}
              className="size-11 items-center justify-center active:opacity-60"
            >
              <Icon icon={ChevronDown} size={20} tone="label" />
            </Pressable>
          </GlassSurface>
        </View>
      ) : null}
    </View>
  );
};
