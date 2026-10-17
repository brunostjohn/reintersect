import type { LegendListRef } from "@legendapp/list/react-native";
import type { ArchiveMessage } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { useResolvedScheme } from "@/hooks/useTheme";
import { ArchiveMessageRow } from "./ArchiveMessageRow";
import { ArchiveMessageIndex } from "./archiveMessageIndex";

const EDGE_THRESHOLD = 0.85;
const END_PADDING = 24;
const PULSE_WINDOW_MS = 5000;
const TARGET_VIEW_POSITION = 0.5;
const ARCHIVE_ROW_ESTIMATE = 72;
const ARCHIVE_MVCP = { data: true };

export interface ArchiveFeedProps {
  listKey: string;
  messages: ReadonlyArray<ArchiveMessage>;
  messageId: string | undefined;
  targetIndex: number | undefined;
  showChannel: boolean;
  loadingNewer: boolean;
  onStartReached: () => void;
  onEndReached: () => void;
}

interface ArchiveListProps extends Omit<ArchiveFeedProps, "listKey"> {
  pulseId: string | undefined;
}

const ArchiveList = ({
  messages,
  messageId,
  targetIndex,
  showChannel,
  pulseId,
  loadingNewer,
  onStartReached,
  onEndReached,
}: ArchiveListProps) => {
  const headerHeight = useSettledHeaderHeight();
  const tabBarInset = useTabBarInset();
  const listRef = useRef<LegendListRef>(null);
  const [initialTarget] = useState(targetIndex);
  const placedTarget = useRef(initialTarget !== undefined);
  const latest = messageId === undefined;
  const rowData = useMemo(
    () => ({ messages, showChannel, pulseId }),
    [messages, showChannel, pulseId],
  );

  useEffect(() => {
    if (targetIndex === undefined || placedTarget.current) return;
    placedTarget.current = true;
    void listRef.current?.scrollToIndex({
      animated: false,
      index: targetIndex,
      viewPosition: TARGET_VIEW_POSITION,
    });
  }, [targetIndex]);

  return (
    <LegendList
      testID="chatArchiveList"
      ref={listRef}
      data={messages}
      extraData={rowData}
      keyExtractor={(message) => message.id}
      renderItem={({ item, index, data }) => (
        <ArchiveMessageRow
          message={item}
          previous={data[index - 1]}
          highlighted={item.id === pulseId}
        />
      )}
      recycleItems
      estimatedItemSize={ARCHIVE_ROW_ESTIMATE}
      maintainVisibleContentPosition={ARCHIVE_MVCP}
      alignItemsAtEnd={latest}
      initialScrollAtEnd={latest}
      initialScrollIndex={
        initialTarget === undefined
          ? undefined
          : { index: initialTarget, viewPosition: TARGET_VIEW_POSITION }
      }
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        paddingBottom: END_PADDING + tabBarInset,
        paddingTop: Platform.OS === "ios" ? 0 : headerHeight,
      }}
      scrollIndicatorInsets={{ bottom: tabBarInset }}
      scrollsToTop={false}
      onStartReached={onStartReached}
      onStartReachedThreshold={EDGE_THRESHOLD}
      onEndReached={onEndReached}
      onEndReachedThreshold={EDGE_THRESHOLD}
      ListFooterComponent={loadingNewer ? <ListFooterSpinner /> : null}
    />
  );
};

export const ArchiveOlderSpinner = () => {
  const headerHeight = useSettledHeaderHeight();

  return (
    <View pointerEvents="none" className="absolute inset-x-0" style={{ top: headerHeight }}>
      <ListFooterSpinner />
    </View>
  );
};

export const ArchiveFeed = ({ listKey, ...list }: ArchiveFeedProps) => {
  const scheme = useResolvedScheme();
  const { messageId } = list;
  const [pulseId, setPulseId] = useState(messageId);

  useEffect(() => {
    setPulseId(messageId);
    if (messageId === undefined) return;
    const timer = setTimeout(() => setPulseId(undefined), PULSE_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [messageId]);

  return (
    <ArchiveMessageIndex rows={list.messages}>
      <ArchiveList key={`${listKey}:${scheme}`} {...list} pulseId={pulseId} />
    </ArchiveMessageIndex>
  );
};
