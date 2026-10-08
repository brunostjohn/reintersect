import type { ConversationType } from "@reintersect/database/browser";
import type { AgentEvent, AgentTurnContext } from "@/components/agents/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { AgentTranscriptEvent } from "@/components/agents/AgentTranscriptEvent";
import { AgentTranscriptSkeleton } from "@/components/agents/AgentTranscriptSkeleton";
import { AgentTurn } from "@/components/agents/AgentTurn";
import { useAgentTranscriptWindow } from "@/components/agents/useAgentTranscriptWindow";
import { turnMessageOf } from "@/lib/agents/agentTurn";
import { buildAgentMessageView } from "@/lib/agents/messageProgress";
import { transcriptEntries } from "@/lib/agents/transcriptEntries";

const NO_LIVE_MESSAGES: ReadonlyMap<string, never> = new Map<string, never>();

const NO_ANCHORS: readonly never[] = [];

const settled = () => Promise.resolve();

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
  const turn: AgentTurnContext = {
    conversationId,
    conversationType,
    liveById: NO_LIVE_MESSAGES,
    anchorsFor: () => NO_ANCHORS,
    streaming: false,
    canWrite: false,
    isGenerating: running,
    latestTurnCompacted: false,
    lastAssistantMessageId: chronologicalEvents.findLast((event) => !!event.assistantMessage)
      ?.assistantMessage?.id,
    reactionsEnabled: false,
    showAuthors: false,
    pendingClientTool: false,
    retryPending: false,
    readOnly: true,
    onRegenerate: settled,
    onContinue: settled,
    onSaveEditedMessage: settled,
  };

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
    <ScrollView
      testID="subagentTranscript"
      accessibilityLabel={m.agents_panel_subagent_transcript_label()}
      contentContainerClassName="gap-6 px-4 pt-3 pb-10"
      onScroll={(event) => {
        const { contentOffset } = event.nativeEvent;

        if (contentOffset.y < 40 && transcript.hasOlder && !transcript.olderPending)
          transcript.loadOlder();
      }}
      scrollEventThrottle={64}
    >
      {transcript.olderPending ? <ActivityIndicator /> : null}
      {entries.map((entry, index) => {
        if (entry.kind === "turn") return <AgentTurn key={entry.key} entry={entry} turn={turn} />;
        if (entry.kind === "live") return null;

        const next = entries[index + 1];

        return (
          <AgentTranscriptEvent
            key={entry.key}
            event={entry.event}
            turn={turn}
            nextReply={next?.kind === "turn" ? turnMessageOf(next) : undefined}
          />
        );
      })}
    </ScrollView>
  );
};
