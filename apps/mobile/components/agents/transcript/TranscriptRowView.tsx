/** @jsxImportSource react */
import type { AgentEvent, AgentTurnContext } from "@/components/agents/types";
import type { TranscriptRow } from "./transcriptRows";
import type { TurnView } from "./turnView";
import { memo, useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { AgentLiveUserMessage } from "@/components/agents/AgentMessage";
import { AgentTranscriptEvent } from "@/components/agents/AgentTranscriptEvent";
import { turnMessageOf } from "@/lib/agents/agentTurn";
import { ListRowKeyContext } from "@/lib/lists/listRowKey";
import { AgentTurnEnd, AgentTurnSegment } from "./AgentTurnRows";
import {
  TRANSCRIPT_EDGE_SLOT,
  TRANSCRIPT_ROW_GUTTER,
  TRANSCRIPT_ROW_SPACING,
} from "./transcriptLayout";

export type AgentTranscriptRow = TranscriptRow<AgentEvent, TurnView>;

const ROW_SPACING = StyleSheet.create({
  none: { paddingHorizontal: TRANSCRIPT_ROW_GUTTER, paddingTop: TRANSCRIPT_ROW_SPACING.none },
  inner: { paddingHorizontal: TRANSCRIPT_ROW_GUTTER, paddingTop: TRANSCRIPT_ROW_SPACING.inner },
  entry: { paddingHorizontal: TRANSCRIPT_ROW_GUTTER, paddingTop: TRANSCRIPT_ROW_SPACING.entry },
});

const styles = StyleSheet.create({
  edge: { alignItems: "center", height: TRANSCRIPT_EDGE_SLOT, justifyContent: "center" },
});

interface TranscriptEdgeSpinnerProps {
  spinning?: boolean;
}

export const TranscriptEdgeSpinner = ({ spinning = true }: TranscriptEdgeSpinnerProps) => (
  <View style={styles.edge}>{spinning ? <ActivityIndicator size="small" /> : null}</View>
);

interface TranscriptGapProps {
  pending: boolean;
  onReach: () => void;
}

const TranscriptGap = ({ pending, onReach }: TranscriptGapProps) => {
  useEffect(() => {
    if (!pending) onReach();
  }, [pending, onReach]);

  return <TranscriptEdgeSpinner />;
};

interface TranscriptRowContentProps {
  row: AgentTranscriptRow;
  turn: AgentTurnContext;
  newerPending: boolean;
  onReachGap: () => void;
}

const nextReplyOf = (row: AgentTranscriptRow) =>
  row.kind === "event" && row.next?.kind === "turn" ? turnMessageOf(row.next) : undefined;

export const sameTranscriptRow = (previous: AgentTranscriptRow, next: AgentTranscriptRow) => {
  if (previous === next) return true;
  if (previous.key !== next.key || previous.spacing !== next.spacing) return false;

  switch (next.kind) {
    case "event":
      return (
        previous.kind === "event" &&
        previous.event === next.event &&
        nextReplyOf(previous) === nextReplyOf(next)
      );
    case "live":
      return previous.kind === "live" && previous.message === next.message;
    case "segment":
      return (
        previous.kind === "segment" &&
        previous.view === next.view &&
        previous.segment === next.segment &&
        previous.leads === next.leads
      );
    case "turnEnd":
      return previous.kind === "turnEnd" && previous.view === next.view;
    case "gap":
      return previous.kind === "gap";
  }
};

const sameRowProps = (previous: TranscriptRowContentProps, next: TranscriptRowContentProps) =>
  sameTranscriptRow(previous.row, next.row) &&
  previous.turn === next.turn &&
  (next.row.kind !== "gap" ||
    (previous.newerPending === next.newerPending && previous.onReachGap === next.onReachGap));

const TranscriptRowContent = ({
  row,
  turn,
  newerPending,
  onReachGap,
}: TranscriptRowContentProps) => {
  switch (row.kind) {
    case "event":
      return <AgentTranscriptEvent event={row.event} turn={turn} nextReply={nextReplyOf(row)} />;
    case "live":
      return <AgentLiveUserMessage message={row.message} />;
    case "segment":
      return <AgentTurnSegment view={row.view} segment={row.segment} turn={turn} />;
    case "turnEnd":
      return <AgentTurnEnd view={row.view} turn={turn} />;
    case "gap":
      return <TranscriptGap key={row.key} pending={newerPending} onReach={onReachGap} />;
  }
};

const RowFrame = (props: TranscriptRowContentProps) => {
  const { row } = props;

  return (
    <ListRowKeyContext.Provider value={row.key}>
      <View
        testID={
          row.kind === "segment" && row.leads ? `agentMessage-${row.view.messageId}` : undefined
        }
        style={ROW_SPACING[row.spacing]}
      >
        <TranscriptRowContent {...props} />
      </View>
    </ListRowKeyContext.Provider>
  );
};

export const TranscriptRowView = memo(RowFrame, sameRowProps);
