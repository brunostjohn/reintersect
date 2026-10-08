import type { ArchiveMessage } from "./types";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { useResolvedScheme } from "@/hooks/useTheme";
import { ArchiveMessageRow } from "./ArchiveMessageRow";
import { ArchiveMessageIndex } from "./archiveMessageIndex";

const EDGE_THRESHOLD = 0.85;
const END_PADDING = 24;
const PULSE_WINDOW_MS = 5000;

export interface ArchiveFeedProps {
  listKey: string;
  messages: ReadonlyArray<ArchiveMessage>;
  messageId: string | undefined;
  targetIndex: number | undefined;
  showChannel: boolean;
  loadingOlder: boolean;
  loadingNewer: boolean;
  onStartReached: () => void;
  onEndReached: () => void;
}

export const ArchiveFeed = ({
  listKey,
  messages,
  messageId,
  targetIndex,
  showChannel,
  loadingOlder,
  loadingNewer,
  onStartReached,
  onEndReached,
}: ArchiveFeedProps) => {
  const headerHeight = useHeaderHeight();
  const scheme = useResolvedScheme();
  const renderKey = `${listKey}:${scheme}`;
  const listRef = useRef<FlashListRef<ArchiveMessage>>(null);
  const scrolledTarget = useRef<string | null>(null);
  const [pulseId, setPulseId] = useState(messageId);

  const scrollToTarget = () => {
    if (targetIndex === undefined || scrolledTarget.current === renderKey) return;
    scrolledTarget.current = renderKey;
    void listRef.current?.scrollToIndex({ animated: false, index: targetIndex, viewPosition: 0.5 });
  };

  useEffect(() => {
    if (targetIndex === undefined) return;
    const frame = requestAnimationFrame(scrollToTarget);
    return () => cancelAnimationFrame(frame);
  });

  useEffect(() => {
    setPulseId(messageId);
    if (messageId === undefined) return;
    const timer = setTimeout(() => setPulseId(undefined), PULSE_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [messageId]);

  return (
    <ArchiveMessageIndex rows={messages}>
      <FlashList
        testID="chatArchiveList"
        key={renderKey}
        ref={listRef}
        data={messages}
        extraData={`${showChannel}:${pulseId ?? ""}`}
        keyExtractor={(message) => message.id}
        renderItem={({ item, index }) => (
          <ArchiveMessageRow
            message={item}
            previous={messages[index - 1]}
            highlighted={item.id === pulseId}
          />
        )}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          paddingBottom: END_PADDING,
          paddingTop: Platform.OS === "ios" ? 0 : headerHeight,
        }}
        maintainVisibleContentPosition={{ startRenderingFromBottom: messageId === undefined }}
        onStartReached={onStartReached}
        onStartReachedThreshold={EDGE_THRESHOLD}
        onEndReached={onEndReached}
        onEndReachedThreshold={EDGE_THRESHOLD}
        onContentSizeChange={scrollToTarget}
        ListHeaderComponent={loadingOlder ? <ListFooterSpinner /> : null}
        ListFooterComponent={loadingNewer ? <ListFooterSpinner /> : null}
      />
    </ArchiveMessageIndex>
  );
};
