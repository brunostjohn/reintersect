import type { ModelProvider } from "@reintersect/database";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ComponentProps } from "react";
import type { AgentPendingClientTool } from "@/components/agents/AgentClientToolCard";
import type { AgentClientToolResponse } from "@/hooks/agents/useAgentClientTools";
import type { AgentProviderBlock } from "@/hooks/agents/useAgentModelProviderGate";
import type { useAgentModels } from "@/lib/agents/model";
import { m } from "@reintersect/copy/messages";
import { View } from "react-native";
import { AgentClientToolCard } from "@/components/agents/AgentClientToolCard";
import { AgentConversationRecovery } from "@/components/agents/AgentConversationRecovery";
import { AgentModelControls } from "@/components/agents/AgentModelControls";
import { AgentPrompt } from "@/components/agents/AgentPrompt";
import { AgentProviderNotice, isProviderBlocked } from "@/components/agents/AgentProviderNotice";
import { AgentQueue } from "@/components/agents/AgentQueue";
import { AgentTodos } from "@/components/agents/AgentTodos";
import { GlassSurface } from "@/components/GlassButton";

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

const FooterNotice = ({ message, onRetry }: FooterNoticeProps) => (
  <View className="px-3 pb-1.5">
    <GlassSurface radius={20} className="px-3.5">
      <AgentConversationRecovery message={message} onRetry={onRetry} />
    </GlassSurface>
  </View>
);

export const AgentConversationFooter = ({
  conversation,
  conversationId,
  queuedMessages,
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
  queueError,
  streamFailed,
  turnFailed,
  onRetryQueue,
  onReconnect,
  onRetryTurn,
  onSend,
  onSteer,
  onStop,
}: AgentConversationFooterProps) => (
  <>
    <AgentTodos todos={conversation.todos} />
    <AgentQueue
      conversationId={conversationId}
      items={queuedMessages ?? []}
      canWrite={canWrite}
      providerReady={providerReady}
      generating={isGenerating}
      paused={!!conversation.queuePausedAt}
      modelId={conversation.modelId}
      modelProvider={conversation.modelProvider}
      reasoningEffort={conversation.reasoningEffort}
    />
    {queueError ? (
      <FooterNotice message={m.mobile_agent_queue_load_failed()} onRetry={onRetryQueue} />
    ) : null}
    {streamFailed ? (
      <FooterNotice message={m.agents_native_stream_failed()} onRetry={onReconnect} />
    ) : null}
    {turnFailed ? (
      <FooterNotice message={m.agents_native_stream_failed()} onRetry={onRetryTurn} />
    ) : null}
    {isProviderBlocked(providerBlock) && !clientTool ? (
      <View className="px-3 pt-1 pb-2">
        <GlassSurface radius={26}>
          <AgentProviderNotice
            composer
            blockedBy={providerBlock}
            requiredProvider={conversation.modelProvider}
            staleProviders={staleProviders}
            agent={conversation.conversationType}
            shared={shared}
          />
        </GlassSurface>
      </View>
    ) : null}
    {clientTool ? (
      <AgentClientToolCard
        tool={clientTool}
        conversationId={conversationId}
        onRespond={onClientTool}
      />
    ) : null}
    {myUserId && canWrite && !clientTool && !isProviderBlocked(providerBlock) ? (
      <AgentPrompt
        key={`${myUserId}:${conversation.organizationId}:${conversationId}:${prefill.revision}`}
        draftKey={`agent:${myUserId}:${conversation.organizationId}:${conversationId}:files`}
        initialText={prefill.text}
        onSend={onSend}
        onSteer={providerReady && isGenerating && !stopping ? onSteer : undefined}
        onStop={onStop}
        stopping={stopping}
        queued={!!streamId}
        busy={!(models.data?.models.length && providerReady)}
        modelMenu={<AgentModelControls conversation={conversation} models={models} />}
      />
    ) : null}
  </>
);
