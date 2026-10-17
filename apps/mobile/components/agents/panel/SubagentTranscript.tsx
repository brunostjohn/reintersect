import type { LegendListRef, LegendListRenderItemProps } from "@legendapp/list/react-native";
import type { ConversationType } from "@reintersect/database/browser";
import type { LayoutChangeEvent } from "react-native";
import type { AgentTranscriptRow } from "@/components/agents/transcript/TranscriptRowView";
import type { AgentEvent, AgentTurnContext } from "@/components/agents/types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useCallback, useMemo, useRef } from "react";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { AgentTranscriptSkeleton } from "@/components/agents/AgentTranscriptSkeleton";
import {
  sameTranscriptRow,
  TranscriptEdgeSpinner,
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
import { transcriptRows, transcriptRowType } from "@/components/agents/transcript/transcriptRows";
import { stableTurnView } from "@/components/agents/transcript/turnViewCache";
import { useTranscriptLanding } from "@/components/agents/transcript/useTranscriptLanding";
import { useTranscriptListScroll } from "@/components/agents/transcript/useTranscriptListScroll";
import { useTranscriptRowEstimates } from "@/components/agents/transcript/useTranscriptRowEstimates";
import { useAgentTranscriptWindow } from "@/components/agents/useAgentTranscriptWindow";
import { buildAgentMessageView } from "@/lib/agents/messageProgress";
import { transcriptEntries } from "@/lib/agents/transcriptEntries";

const NO_LIVE_MESSAGES: ReadonlyMap<string, never> = new Map<string, never>();

const NO_ANCHORS: readonly never[] = [];

const noAnchors = () => NO_ANCHORS;

const CONTENT_STYLE = { paddingTop: 12, paddingBottom: 40 };

const settled = () => Promise.resolve();

const noop = () => undefined;

const rowKey = (row: AgentTranscriptRow) => row.key;

const rowType = (row: AgentTranscriptRow) => transcriptRowType(row);

interface SubagentTranscriptProps {
  conversationId: string;
  conversationType: ConversationType;
  running: boolean;
}

export const SubagentTranscript = ({
  conversationId,
  conversationType,
  running,
}: SubagentTranscriptProps) => {
  const listRef = useRef<LegendListRef>(null);
  const reduceMotion = useReducedMotion();
  const transcript = useAgentTranscriptWindow({ conversationId, messageId: undefined });
  const { chronologicalEvents } = buildAgentMessageView({
    events: transcript.events,
    targetPage: [],
    targetEvent: undefined,
    liveMessages: [],
  });
  const entries = transcriptEntries<AgentEvent>({
    events: chronologicalEvents,
    liveMessages: [],
  });
  const lastAssistantMessageId = chronologicalEvents.findLast((event) => !!event.assistantMessage)
    ?.assistantMessage?.id;
  const turn = useMemo<AgentTurnContext>(
    () => ({
      conversationId,
      conversationType,
      liveById: NO_LIVE_MESSAGES,
      anchorsFor: noAnchors,
      streaming: false,
      canWrite: false,
      isGenerating: running,
      latestTurnCompacted: false,
      lastAssistantMessageId,
      reactionsEnabled: false,
      showAuthors: false,
      pendingClientTool: false,
      retryPending: false,
      readOnly: true,
      onRegenerate: settled,
      onContinue: settled,
      onSaveEditedMessage: settled,
    }),
    [conversationId, conversationType, running, lastAssistantMessageId],
  );
  const rows = transcriptRows({
    entries,
    viewOf: (entry) => stableTurnView({ entry, rowTurn: turn, viewTurn: turn }),
    gapAfterEventId: undefined,
    leading: transcript.olderPending,
  });
  const landing = useTranscriptLanding({
    listRef,
    anchored: false,
    rowCount: rows.length,
    targetIndex: -1,
    targetMissing: false,
    clearance: 0,
  });
  const estimates = useTranscriptRowEstimates({
    scope: conversationId,
    readOnly: true,
    surface: "sheet",
  });
  const scroll = useTranscriptListScroll({
    listRef,
    anchored: false,
    endProven: true,
    landing: !landing.ready,
    ready: landing.ready,
    reduceMotion,
    paging: transcript,
    onCalmChange: (calm) => {
      if (calm) estimates.auditList(listRef.current?.getState());
    },
  });
  const latestTurn = useRef(turn);
  latestTurn.current = turn;
  const renderItem = useCallback(
    ({ item }: LegendListRenderItemProps<AgentTranscriptRow>) => (
      <TranscriptRowView
        row={item}
        turn={latestTurn.current}
        newerPending={false}
        onReachGap={noop}
      />
    ),
    [],
  );

  if (entries.length === 0 && transcript.eventsDetails?.type === "error")
    return (
      <Text accessibilityRole="alert" className="p-8 text-center text-muted-foreground">
        {m.agents_messages_load_failed()}
      </Text>
    );
  if (entries.length === 0 && transcript.eventsDetails?.type !== "complete")
    return (
      <View className="px-4 pt-3">
        <AgentTranscriptSkeleton glass />
      </View>
    );

  return (
    <View className="flex-1">
      <LegendList
        {...scroll.listProps}
        {...landing.initialScroll}
        ref={listRef}
        testID="subagentTranscript"
        accessibilityLabel={m.agents_panel_subagent_transcript_label()}
        data={rows}
        renderItem={renderItem}
        keyExtractor={rowKey}
        getItemType={rowType}
        getEstimatedItemSize={estimates.estimateItem}
        itemsAreEqual={sameTranscriptRow}
        estimatedItemSize={TRANSCRIPT_ROW_ESTIMATE}
        estimatedListSize={estimates.listSize}
        estimatedHeaderSize={transcript.olderPending ? TRANSCRIPT_EDGE_SLOT : 0}
        extraData={turn}
        recycleItems
        alignItemsAtEnd
        maintainVisibleContentPosition={TRANSCRIPT_MVCP}
        maintainScrollAtEnd={transcriptFollow({
          following: true,
          generating: running,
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
        drawDistance={transcriptDrawDistance(landing.ready)}
        contentContainerStyle={CONTENT_STYLE}
        scrollEventThrottle={16}
        ListHeaderComponent={transcript.olderPending ? <TranscriptEdgeSpinner /> : null}
      />
    </View>
  );
};
