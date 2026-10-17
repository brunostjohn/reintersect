import type { LegendListRef, LegendListRenderItemProps } from "@legendapp/list/react-native";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ReactNode } from "react";
import type { LayoutChangeEvent } from "react-native";
import type { AgentTranscriptRow } from "@/components/agents/transcript/TranscriptRowView";
import type { AgentEvent, AgentTurnContext } from "@/components/agents/types";
import type { AgentTranscriptWindow } from "@/components/agents/useAgentTranscriptWindow";
import type { TranscriptEntry } from "@/lib/agents/transcriptEntries";
import { LegendList } from "@legendapp/list/react-native";
import { useCallback, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import {
  TranscriptLeading,
  TranscriptNotices,
} from "@/components/agents/transcript/TranscriptChrome";
import {
  sameTranscriptRow,
  TranscriptRowView,
} from "@/components/agents/transcript/TranscriptRowView";
import {
  TRANSCRIPT_EDGE_SLOT,
  TRANSCRIPT_ROW_ESTIMATE,
} from "@/components/agents/transcript/transcriptLayout";
import {
  TRANSCRIPT_FOLLOW_THRESHOLD,
  TRANSCRIPT_MVCP,
  transcriptDrawDistance,
  transcriptFollow,
} from "@/components/agents/transcript/transcriptList";
import { transcriptEndProven } from "@/components/agents/transcript/transcriptPaging";
import {
  rowIndexOfEntry,
  transcriptRows,
  transcriptRowType,
} from "@/components/agents/transcript/transcriptRows";
import { stableTurnView } from "@/components/agents/transcript/turnViewCache";
import { useRowTurn } from "@/components/agents/transcript/useRowTurn";
import { useTranscriptLanding } from "@/components/agents/transcript/useTranscriptLanding";
import { useTranscriptListScroll } from "@/components/agents/transcript/useTranscriptListScroll";
import { useTranscriptRowEstimates } from "@/components/agents/transcript/useTranscriptRowEstimates";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { SCROLL_EDGE_CLEARANCE } from "@/components/native/scrollEdge";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { transcriptEntries } from "@/lib/agents/transcriptEntries";

const CONTENT_GAP = 12;

interface AgentTranscriptProps {
  events: readonly AgentEvent[];
  turn: AgentTurnContext;
  window: AgentTranscriptWindow;
  onRetry: () => void;
  transcriptError: boolean;
  messageId?: string;
  liveMessages: readonly AgentUIMessage[];
  streamId: string | null | undefined;
  bottomInset: number;
  emptyState?: ReactNode;
  failedNotice?: ReactNode;
  loading: boolean;
}

const isTargetEntry = (entry: TranscriptEntry<AgentEvent>, messageId: string | undefined) => {
  if (messageId === undefined) return false;
  if (entry.kind === "turn") return entry.messageId === messageId;
  return entry.kind === "event" && entry.event.userMessage?.id === messageId;
};

const rowKey = (row: AgentTranscriptRow) => row.key;

const rowType = (row: AgentTranscriptRow) => transcriptRowType(row);

export const AgentTranscript = ({
  events,
  turn,
  window,
  onRetry,
  transcriptError,
  messageId,
  liveMessages,
  streamId,
  bottomInset,
  emptyState,
  failedNotice,
  loading,
}: AgentTranscriptProps) => {
  const listRef = useRef<LegendListRef>(null);
  const headerHeight = useSettledHeaderHeight();
  const reduceMotion = useReducedMotion();
  const olderRow = window.hasOlder || window.olderPending;
  const edgeSlot = olderRow || window.olderRequested;
  const leading = loading || emptyState !== undefined || transcriptError || edgeSlot;
  const rowTurn = useRowTurn(turn);
  const viewTurn = { ...rowTurn, liveById: turn.liveById, anchorsFor: turn.anchorsFor };
  const entries = transcriptEntries({ events, liveMessages });
  const rows = transcriptRows({
    entries,
    viewOf: (entry) => stableTurnView({ entry, rowTurn, viewTurn }),
    gapAfterEventId: window.gapAfterEventId,
    leading,
  });
  const endProven = transcriptEndProven(window);
  const landing = useTranscriptLanding({
    listRef,
    anchored: messageId !== undefined,
    rowCount: rows.length,
    targetIndex: rowIndexOfEntry(
      rows,
      entries.find((entry) => isTargetEntry(entry, messageId))?.key,
    ),
    targetMissing: window.targetMissing,
    clearance: headerHeight + SCROLL_EDGE_CLEARANCE,
  });
  const estimates = useTranscriptRowEstimates({
    scope: turn.conversationId,
    readOnly: false,
    surface: "screen",
  });
  const settled = landing.landed && landing.ready;
  const scroll = useTranscriptListScroll({
    listRef,
    anchored: messageId !== undefined,
    endProven,
    landing: !settled,
    ready: landing.ready,
    reduceMotion,
    paging: window,
    topInset: headerHeight,
    bottomInset,
    onCalmChange: (calm) => {
      if (calm) estimates.auditList(listRef.current?.getState());
    },
  });
  const { newerPending, loadNewer } = window;
  const latest = useRef({ rowTurn, newerPending, loadNewer });
  latest.current = { rowTurn, newerPending, loadNewer };
  const reachGap = useCallback(() => latest.current.loadNewer(), []);
  const renderItem = useCallback(
    ({ item }: LegendListRenderItemProps<AgentTranscriptRow>) => (
      <TranscriptRowView
        row={item}
        turn={latest.current.rowTurn}
        newerPending={latest.current.newerPending}
        onReachGap={reachGap}
      />
    ),
    [reachGap],
  );
  const extraData = useMemo(() => ({ rowTurn, newerPending }), [rowTurn, newerPending]);
  const contentStyle = useMemo(
    () => ({ paddingTop: headerHeight + CONTENT_GAP, paddingBottom: bottomInset + CONTENT_GAP }),
    [headerHeight, bottomInset],
  );
  const indicatorInsets = useMemo(
    () => ({ top: headerHeight, bottom: bottomInset }),
    [headerHeight, bottomInset],
  );

  return (
    <View collapsable={false} className="flex-1">
      <LegendList
        {...scroll.listProps}
        {...landing.initialScroll}
        ref={listRef}
        testID="agentTranscript"
        data={rows}
        renderItem={renderItem}
        keyExtractor={rowKey}
        getItemType={rowType}
        getEstimatedItemSize={estimates.estimateItem}
        itemsAreEqual={sameTranscriptRow}
        estimatedItemSize={TRANSCRIPT_ROW_ESTIMATE}
        estimatedListSize={estimates.listSize}
        estimatedHeaderSize={leading ? TRANSCRIPT_EDGE_SLOT : 0}
        extraData={extraData}
        recycleItems
        alignItemsAtEnd
        maintainVisibleContentPosition={TRANSCRIPT_MVCP}
        maintainScrollAtEnd={transcriptFollow({
          following: endProven && landing.landed,
          generating: turn.isGenerating,
          reduceMotion,
        })}
        maintainScrollAtEndThreshold={TRANSCRIPT_FOLLOW_THRESHOLD}
        onReady={() => {
          landing.onReady();
          estimates.auditList(listRef.current?.getState());
        }}
        onItemSizeChanged={estimates.recordItem}
        onLayout={(event: LayoutChangeEvent) => {
          estimates.measureList(event.nativeEvent.layout);
          scroll.listProps.onLayout(event);
        }}
        scrollsToTop={false}
        drawDistance={transcriptDrawDistance(settled)}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={contentStyle}
        scrollIndicatorInsets={indicatorInsets}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        ListHeaderComponent={
          leading ? (
            <TranscriptLeading
              loading={loading}
              emptyState={emptyState}
              transcriptError={transcriptError}
              olderRow={olderRow}
              edgeSlot={edgeSlot}
              onRetry={onRetry}
            />
          ) : null
        }
        ListFooterComponent={
          <TranscriptNotices
            responding={!!streamId && !turn.streaming}
            failedNotice={failedNotice}
            targetMissing={window.targetMissing}
          />
        }
      />
      <HeaderEdgeDepth top={headerHeight} />
      {landing.landed ? null : <View style={StyleSheet.absoluteFill} className="bg-background" />}
    </View>
  );
};
