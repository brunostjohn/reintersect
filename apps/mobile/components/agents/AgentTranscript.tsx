import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ReactNode } from "react";
import type { LayoutChangeEvent } from "react-native";
import type { AgentEvent, AgentTurnContext } from "@/components/agents/types";
import type { TranscriptEntry } from "@/lib/agents/transcriptEntries";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useHeaderHeight } from "expo-router/react-navigation";
import { Fragment } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { AgentConversationRecovery } from "@/components/agents/AgentConversationRecovery";
import { AgentLiveUserMessage } from "@/components/agents/AgentMessage";
import { AgentTranscriptEvent } from "@/components/agents/AgentTranscriptEvent";
import { AgentTranscriptSkeleton } from "@/components/agents/AgentTranscriptSkeleton";
import { AgentTurn } from "@/components/agents/AgentTurn";
import {
  type AgentTranscriptWindow,
  useTranscriptEdges,
} from "@/components/agents/useTranscriptEdges";
import { useTranscriptScroll } from "@/hooks/agents/useTranscriptScroll";
import { turnMessageOf } from "@/lib/agents/agentTurn";
import { transcriptEntries } from "@/lib/agents/transcriptEntries";

type Entry = TranscriptEntry<AgentEvent>;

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

const EdgeSpinner = () => (
  <View className="h-11 items-center justify-center">
    <ActivityIndicator size="small" />
  </View>
);

const isTargetEntry = (entry: Entry, messageId: string | undefined) => {
  if (messageId === undefined) return false;
  if (entry.kind === "turn") return entry.messageId === messageId;
  return entry.kind === "event" && entry.event.userMessage?.id === messageId;
};

const entryEventIds = (entry: Entry) => {
  if (entry.kind === "turn") return entry.eventIds;
  return entry.kind === "event" ? [entry.event.id] : [];
};

interface EntryRowProps {
  entry: Entry;
  next: Entry | undefined;
  turn: AgentTurnContext;
  onLayout?: (event: LayoutChangeEvent) => void;
}

const EntryRow = ({ entry, next, turn, onLayout }: EntryRowProps) => {
  if (entry.kind === "turn") return <AgentTurn entry={entry} turn={turn} onLayout={onLayout} />;
  if (entry.kind === "live") return <AgentLiveUserMessage message={entry.message} />;
  return (
    <AgentTranscriptEvent
      event={entry.event}
      turn={turn}
      nextReply={next?.kind === "turn" ? turnMessageOf(next) : undefined}
      onLayout={onLayout}
    />
  );
};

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
  const { ref, scrollProps, scrollToTarget } = useTranscriptScroll({
    anchoredToMessage: messageId !== undefined,
    streaming: turn.streaming,
  });
  const edges = useTranscriptEdges(window);
  const headerHeight = useHeaderHeight();
  const olderRow = window.hasOlder || window.olderPending;
  const leadingChrome = loading || emptyState !== undefined || transcriptError || olderRow;
  const entries = transcriptEntries({ events, liveMessages });

  return (
    <ScrollView
      ref={ref}
      testID="agentTranscript"
      contentInsetAdjustmentBehavior="never"
      contentInset={{ top: headerHeight }}
      contentOffset={{ x: 0, y: -headerHeight }}
      contentContainerClassName="gap-6 px-4 pt-3"
      contentContainerStyle={{ paddingBottom: bottomInset + 12 }}
      scrollIndicatorInsets={{ top: headerHeight, bottom: bottomInset }}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      {...scrollProps}
      onScroll={(event) => {
        scrollProps.onScroll(event);
        edges.onScroll(event);
      }}
    >
      <View collapsable={false} className={leadingChrome ? "gap-6" : "-mb-6"}>
        {loading ? <AgentTranscriptSkeleton /> : null}
        {emptyState}
        {transcriptError ? (
          <AgentConversationRecovery message={m.agents_native_load_failed()} onRetry={onRetry} />
        ) : null}
        {olderRow ? <EdgeSpinner /> : null}
      </View>
      {entries.map((entry, index) => {
        const target = isTargetEntry(entry, messageId);
        const gap = entryEventIds(entry).some((id) => id === window.gapAfterEventId);
        return (
          <Fragment key={entry.key}>
            <EntryRow
              entry={entry}
              next={entries[index + 1]}
              turn={turn}
              onLayout={
                target || gap
                  ? (layout) => {
                      if (target) scrollToTarget(layout.nativeEvent.layout.y);
                      if (gap) edges.measureGap(layout);
                    }
                  : undefined
              }
            />
            {gap ? <EdgeSpinner /> : null}
          </Fragment>
        );
      })}
      {streamId && !turn.streaming ? (
        <Text className="text-footnote text-muted-foreground">
          {m.agents_native_response_in_progress()}
        </Text>
      ) : null}
      {failedNotice}
      {window.targetMissing ? (
        <Text className="text-footnote text-muted-foreground">
          {m.agents_conversation_permalink_not_found()}
        </Text>
      ) : null}
    </ScrollView>
  );
};
