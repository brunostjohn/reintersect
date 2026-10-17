import type { ModelProvider } from "@reintersect/database";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ComponentProps, ReactNode } from "react";
import type { AgentPendingClientTool } from "@/components/agents/AgentClientToolCard";
import type { AgentClientToolResponse } from "@/hooks/agents/useAgentClientTools";
import type { AgentProviderBlock } from "@/hooks/agents/useAgentModelProviderGate";
import type { useAgentModels } from "@/lib/agents/model";
import { m } from "@reintersect/copy/messages";
import { conversationTurnState } from "@reintersect/zero/helpers";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Animated, { LayoutAnimationConfig, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AgentClientToolCard } from "@/components/agents/AgentClientToolCard";
import { AgentConversationRecovery } from "@/components/agents/AgentConversationRecovery";
import { AgentErrorCard } from "@/components/agents/AgentErrorCard";
import { AgentModelControls } from "@/components/agents/AgentModelControls";
import { AgentPrompt } from "@/components/agents/AgentPrompt";
import { AgentProviderNotice, isProviderBlocked } from "@/components/agents/AgentProviderNotice";
import { AgentQueue } from "@/components/agents/AgentQueue";
import { AgentTodos } from "@/components/agents/AgentTodos";
import { GlassSurface } from "@/components/GlassButton";
import { Presence } from "@/components/native/Presence";
import { presenceSlideIn, presenceSlideOut } from "@/components/native/presenceMotion";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { captureMobileEvent } from "@/lib/analytics";

const SWAP_HEIGHT_ESTIMATE = 120;

export interface AgentComposerPrefill {
  text: string;
  revision: number;
}

interface AgentConversationFooterProps {
  conversation: NonNullable<QueryResultType<typeof queries.ai.conversation>>;
  conversationId: string;
  queuedMessages: QueryResultType<typeof queries.ai.queuedMessages> | undefined;
  models: ReturnType<typeof useAgentModels>;
  myUserId?: string;
  canWrite: boolean;
  shared: boolean;
  providerReady: boolean;
  providerBlock: AgentProviderBlock | null;
  staleProviders: readonly ModelProvider[];
  isGenerating: boolean;
  stopping: boolean;
  streamId: string | null | undefined;
  prefill: AgentComposerPrefill;
  clientTool?: AgentPendingClientTool;
  onClientTool: (response: AgentClientToolResponse) => Promise<void>;
  queueError: boolean;
  streamFailed: boolean;
  connectionLost: boolean;
  turnFailed: boolean;
  onRetryQueue: () => void;
  onReconnect: () => void;
  onRetryTurn: () => void;
  onSend: ComponentProps<typeof AgentPrompt>["onSend"];
  onSteer: ComponentProps<typeof AgentPrompt>["onSteer"];
  onStop?: () => void;
}

interface FooterNoticeProps {
  message: string;
  onRetry: () => void;
}

interface LostConnectionCardProps {
  conversationId: string;
  onRetry: () => void;
}

const LostConnectionCard = ({ conversationId, onRetry }: LostConnectionCardProps) => {
  const noun = useAgentNoun();
  const reportedFor = useRef<string | null>(null);

  useEffect(() => {
    if (reportedFor.current === conversationId) return;
    reportedFor.current = conversationId;
    captureMobileEvent("agent_transport_error_shown", {
      conversation_id: conversationId,
      reason: "lost_connection",
    });
  }, [conversationId]);

  return (
    <View className="px-3 pb-1.5">
      <GlassSurface radius={16}>
        <AgentErrorCard
          className="my-0"
          data={{
            kind: "internal",
            phase: "failed",
            provider: null,
            title: m.errors_agent_lost_connection_title({ noun: noun.lower }),
            detail: m.errors_agent_lost_connection_detail(),
            retryable: true,
          }}
          onRetry={async () => onRetry()}
        />
      </GlassSurface>
    </View>
  );
};

const FooterNotice = ({ message, onRetry }: FooterNoticeProps) => (
  <View className="px-3 pb-1.5">
    <GlassSurface radius={20} className="px-3.5">
      <AgentConversationRecovery message={message} onRetry={onRetry} />
    </GlassSurface>
  </View>
);

type FooterSlot = "tool" | "provider" | "prompt";

interface FooterSlotOptions {
  readonly clientTool: boolean;
  readonly blocked: boolean;
  readonly writer: boolean;
}

const footerSlotOf = ({ clientTool, blocked, writer }: FooterSlotOptions): FooterSlot | null => {
  if (clientTool) return "tool";
  if (blocked) return "provider";

  return writer ? "prompt" : null;
};

interface FooterSwapProps {
  readonly travel: number;
  readonly onHeight: (height: number) => void;
  readonly children: ReactNode;
}

const FooterSwap = ({ travel, onHeight, children }: FooterSwapProps) => {
  const reduceMotion = useReducedMotion();

  return (
    <Animated.View
      entering={presenceSlideIn(reduceMotion, travel)}
      exiting={presenceSlideOut(reduceMotion, travel)}
      onLayout={(event) => onHeight(Math.ceil(event.nativeEvent.layout.height))}
    >
      {children}
    </Animated.View>
  );
};

const FooterComposer = ({
  conversation,
  conversationId,
  models,
  myUserId,
  canWrite,
  shared,
  providerReady,
  providerBlock,
  staleProviders,
  isGenerating,
  stopping,
  streamId,
  prefill,
  clientTool,
  onClientTool,
  onSend,
  onSteer,
  onStop,
}: AgentConversationFooterProps) => {
  const insets = useSafeAreaInsets();
  const [swapHeight, setSwapHeight] = useState(SWAP_HEIGHT_ESTIMATE);
  const blockedBy = isProviderBlocked(providerBlock) ? providerBlock : null;
  const slot = footerSlotOf({
    clientTool: clientTool !== undefined,
    blocked: blockedBy !== null,
    writer: !!myUserId && canWrite,
  });
  const travel = swapHeight + insets.bottom;

  return (
    <LayoutAnimationConfig skipEntering>
      {slot === "tool" && clientTool !== undefined ? (
        <FooterSwap key="tool" travel={travel} onHeight={setSwapHeight}>
          <AgentClientToolCard
            tool={clientTool}
            conversationId={conversationId}
            onRespond={onClientTool}
          />
        </FooterSwap>
      ) : null}
      {slot === "provider" && blockedBy !== null ? (
        <FooterSwap key="provider" travel={travel} onHeight={setSwapHeight}>
          <View className="px-3 pt-1 pb-2">
            <GlassSurface radius={26}>
              <AgentProviderNotice
                composer
                blockedBy={blockedBy}
                requiredProvider={conversation.modelProvider}
                staleProviders={staleProviders}
                agent={conversation.conversationType}
                shared={shared}
              />
            </GlassSurface>
          </View>
        </FooterSwap>
      ) : null}
      {slot === "prompt" && myUserId ? (
        <FooterSwap key="prompt" travel={travel} onHeight={setSwapHeight}>
          <AgentPrompt
            key={`${myUserId}:${conversation.organizationId}:${conversationId}:${prefill.revision}`}
            draftKey={`agent:${myUserId}:${conversation.organizationId}:${conversationId}:files`}
            initialText={prefill.text}
            onSend={onSend}
            onSteer={providerReady && isGenerating && !stopping ? onSteer : undefined}
            steerByDefault={
              conversation.sharedWithCircles.length === 0 &&
              conversation.sharedWithMembers.length === 0
            }
            onStop={onStop}
            stopping={stopping}
            queued={!!streamId}
            busy={!(models.data?.models.length && providerReady)}
            modelMenu={<AgentModelControls conversation={conversation} models={models} />}
          />
        </FooterSwap>
      ) : null}
    </LayoutAnimationConfig>
  );
};

export const AgentConversationFooter = (props: AgentConversationFooterProps) => {
  const {
    conversation,
    conversationId,
    queuedMessages,
    canWrite,
    providerReady,
    isGenerating,
    queueError,
    streamFailed,
    connectionLost,
    turnFailed,
    onRetryQueue,
    onReconnect,
    onRetryTurn,
  } = props;

  return (
    <>
      <AgentTodos todos={conversationTurnState(conversation).todos} />
      <AgentQueue
        conversationId={conversationId}
        items={queuedMessages ?? []}
        canWrite={canWrite}
        providerReady={providerReady}
        generating={isGenerating}
        paused={!!conversationTurnState(conversation).queuePausedAt}
        modelId={conversation.modelId}
        modelProvider={conversation.modelProvider}
        reasoningEffort={conversation.reasoningEffort}
      />
      <Presence value={queueError ? m.mobile_agent_queue_load_failed() : null} variant="glass">
        {(message) => <FooterNotice message={message} onRetry={onRetryQueue} />}
      </Presence>
      <Presence value={connectionLost ? conversationId : null} variant="glass">
        {(lostId) => <LostConnectionCard conversationId={lostId} onRetry={onReconnect} />}
      </Presence>
      <Presence value={streamFailed ? m.agents_native_stream_failed() : null} variant="glass">
        {(message) => <FooterNotice message={message} onRetry={onReconnect} />}
      </Presence>
      <Presence value={turnFailed ? m.agents_native_stream_failed() : null} variant="glass">
        {(message) => <FooterNotice message={message} onRetry={onRetryTurn} />}
      </Presence>
      <FooterComposer {...props} />
    </>
  );
};
