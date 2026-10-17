import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { AgentConversationRecovery } from "@/components/agents/AgentConversationRecovery";
import { AgentTranscriptSkeleton } from "@/components/agents/AgentTranscriptSkeleton";
import { TranscriptEdgeSpinner } from "./TranscriptRowView";

interface TranscriptLeadingProps {
  loading: boolean;
  emptyState?: ReactNode;
  transcriptError: boolean;
  olderRow: boolean;
  edgeSlot: boolean;
  onRetry: () => void;
}

export const TranscriptLeading = ({
  loading,
  emptyState,
  transcriptError,
  olderRow,
  edgeSlot,
  onRetry,
}: TranscriptLeadingProps) => (
  <View className="gap-6 px-4">
    {loading ? <AgentTranscriptSkeleton /> : null}
    {emptyState}
    {transcriptError ? (
      <AgentConversationRecovery message={m.agents_native_load_failed()} onRetry={onRetry} />
    ) : null}
    {edgeSlot ? <TranscriptEdgeSpinner spinning={olderRow} /> : null}
  </View>
);

interface TranscriptNoticesProps {
  responding: boolean;
  failedNotice?: ReactNode;
  targetMissing: boolean;
}

export const TranscriptNotices = ({
  responding,
  failedNotice,
  targetMissing,
}: TranscriptNoticesProps) => {
  if (!(responding || failedNotice || targetMissing)) return null;
  return (
    <View className="gap-6 px-4 pt-6">
      {responding ? (
        <Text className="text-footnote text-muted-foreground">
          {m.agents_native_response_in_progress()}
        </Text>
      ) : null}
      {failedNotice}
      {targetMissing ? (
        <Text className="text-footnote text-muted-foreground">
          {m.agents_conversation_permalink_not_found()}
        </Text>
      ) : null}
    </View>
  );
};
