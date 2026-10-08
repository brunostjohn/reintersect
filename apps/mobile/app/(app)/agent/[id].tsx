import type { AgentPendingClientPart } from "@/components/agents/AgentClientToolCard";
import type { AgentComposerPrefill } from "@/components/agents/AgentConversationFooter";
import type { AgentTurnContext } from "@/components/agents/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { isGenerationActive } from "@reintersect/zero/mutations";
import { captureException } from "@sentry/react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { AgentConversationFooter } from "@/components/agents/AgentConversationFooter";
import { AgentConversationRecovery } from "@/components/agents/AgentConversationRecovery";
import { AgentConversationToolbar } from "@/components/agents/AgentConversationToolbar";
import { AgentFailedReply } from "@/components/agents/AgentFailedReply";
import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentFloatingFooter } from "@/components/agents/AgentFloatingFooter";
import { AgentHeaderTitle } from "@/components/agents/AgentHeaderTitle";
import { AgentShareSheet } from "@/components/agents/AgentShareSheet";
import { AgentStarters } from "@/components/agents/AgentStarters";
import { AgentTranscript } from "@/components/agents/AgentTranscript";
import { AgentMarkdownSendContext } from "@/components/agents/markdown/sendContext";
import { AgentConversationPanel } from "@/components/agents/panel/AgentConversationPanel";
import { useConversationPanel } from "@/components/agents/panel/useConversationPanel";
import { AgentReviewScope } from "@/components/agents/review/AgentReviewScope";
import { useAgentTranscriptWindow } from "@/components/agents/useAgentTranscriptWindow";
import { useAgentAdvancedActions } from "@/hooks/agents/useAgentAdvancedActions";
import { useAgentClientTools } from "@/hooks/agents/useAgentClientTools";
import { useAgentConversationAccess } from "@/hooks/agents/useAgentConversationAccess";
import { useAgentConversationSend } from "@/hooks/agents/useAgentConversationSend";
import { useAgentModelProviderGate } from "@/hooks/agents/useAgentModelProviderGate";
import { useAgentStream } from "@/hooks/agents/useAgentStream";
import { useAgentTranscriptState } from "@/hooks/agents/useAgentTranscriptState";
import { useAgentTurnRewrite } from "@/hooks/agents/useAgentTurnRewrite";
import { useInScreenKeyboard } from "@/hooks/agents/useInScreenKeyboard";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useMe } from "@/hooks/useMe";
import { useModalKeyboardOffset } from "@/hooks/useModalKeyboardOffset";
import { AgentSessionContext } from "@/lib/agents/agentSessionReset";
import { useAgentModels } from "@/lib/agents/model";
import { showToast } from "@/lib/toast";

export default function AgentConversation() {
  const [retry, setRetry] = useState(0);
  return (
    <AgentFeatureGate returnTo="/(app)/(tabs)/(home)">
      <AgentConversationBody key={retry} onRetry={() => setRetry((attempt) => attempt + 1)} />
    </AgentFeatureGate>
  );
}

const reportStreamFailure = (error: unknown) => {
  captureException(error);
  showToast({
    title: m.agents_native_stream_failed(),
    detail: m.common_feedback_please_try_again(),
    kind: "error",
  });
};

const AgentConversationBody = ({ onRetry }: { onRetry: () => void }) => {
  const {
    id,
    messageId,
    share: openShare,
  } = useLocalSearchParams<{
    id: string;
    messageId?: string;
    share?: string;
  }>();
  const conversationId = typeof id === "string" ? id : "";
  const router = useRouter();
  const noun = useAgentNoun();
  const { me } = useMe();
  const [shareOpen, setShareOpen] = useState(openShare === "1");
  const [footerHeight, setFooterHeight] = useState(0);
  const [prefill, setPrefill] = useState<AgentComposerPrefill>({ text: "", revision: 0 });
  const { keyboardShown, keyboardVerticalOffset, measureOffset, rootRef } =
    useModalKeyboardOffset();
  const inScreenKeyboard = useInScreenKeyboard();
  const [conversation, conversationDetails] = useQuery(
    conversationId ? queries.ai.conversation({ id: conversationId }) : undefined,
  );
  const { shareKind, isOwner, canWrite, runStartedByMe } = useAgentConversationAccess({
    conversationId,
    conversation,
    ready: !!conversation && conversationDetails?.type !== "error",
    myMemberId: me?.id,
  });
  const transcriptWindow = useAgentTranscriptWindow({ conversationId, messageId });
  const { eventsDetails } = transcriptWindow;
  const [queuedMessages, queueDetails] = useQuery(
    conversationId ? queries.ai.queuedMessages({ conversationId }) : undefined,
  );
  const models = useAgentModels();
  const providerGate = useAgentModelProviderGate(
    conversation?.modelProvider,
    conversation?.conversationType,
  );
  const chat = useAgentStream(conversationId, {
    modelId: conversation?.modelId ?? undefined,
    modelProvider: conversation?.modelProvider ?? undefined,
    reasoningEffort: conversation?.reasoningEffort ?? undefined,
  });
  const streamId = conversation?.ongoingStreamId;
  const streaming = chat.status === "streaming" || chat.status === "submitted";
  const {
    chronologicalEvents,
    persistedMessages,
    liveById,
    liveOnlyMessages,
    lastTurn,
    lastAssistantMessageId,
    lastUserEvent,
    latestTurnCompacted,
  } = useAgentTranscriptState({
    conversationId,
    transcriptWindow,
    liveMessages: chat.messages,
    anchorsFor: chat.anchorsFor,
  });
  const reactionsEnabled = shareKind !== undefined;
  const isGenerating =
    streaming || (conversation ? isGenerationActive(conversation, Date.now()) : false);
  const panel = useConversationPanel({
    conversationId,
    conversationType: conversation?.conversationType,
    canWrite,
    turnLive: isGenerating,
  });
  const pendingClientPart: AgentPendingClientPart | undefined = isGenerating
    ? undefined
    : lastTurn?.pendingClientPart;
  const clientTool =
    canWrite && runStartedByMe && pendingClientPart && lastTurn
      ? { messageId: lastTurn.messageId, part: pendingClientPart }
      : undefined;
  const connectionPart =
    pendingClientPart?.type === "tool-createConnection" ? pendingClientPart : undefined;
  const { steerMessage, compact, stopGeneration, stopping } = useAgentAdvancedActions({
    conversation,
    conversationId,
    canWrite,
    providerReady: providerGate.ready,
    isGenerating,
    chat,
    pendingClientTool: !!pendingClientPart,
    hasHistory: chronologicalEvents.length > 0,
    queuePosition: queuedMessages?.at(-1)?.position ?? null,
    models: models.data,
  });

  useEffect(() => {
    if (streamId) void chat.resumeStream().catch(captureException);
  }, [streamId, chat.resumeStream]);

  const respondClientTool = useAgentClientTools({
    conversationId,
    canWrite,
    providerReady: providerGate.ready,
    runStartedByMe,
    chat,
    persistedMessages,
    pendingPart: clientTool?.part,
    pendingConnectionId: connectionPart ? lastTurn?.messageId : undefined,
    pendingToolCallId: connectionPart?.toolCallId,
    pendingToolkitSlug:
      connectionPart?.state === "input-available" ? connectionPart.input?.toolkitSlug : undefined,
  });
  const { regenerate, retry, retryPending, regenerating, saveEditedMessage, continueResponse } =
    useAgentTurnRewrite({
      conversationId,
      canWrite,
      providerReady: providerGate.ready,
      isGenerating,
      latestTurnCompacted,
      lastUserEventId: lastUserEvent?.id,
      persistedMessages,
      streamId,
      chat,
    });
  const sendMessage = useAgentConversationSend({
    conversationId,
    conversation,
    canWrite,
    providerReady: providerGate.ready,
    streamId,
    queuedMessages,
    models: models.data,
  });

  const title = (
    <AgentHeaderTitle
      conversationId={conversation?.id}
      title={conversation?.title ?? noun.title}
      generating={isGenerating}
      trailingActions={panel.enabled ? 2 : 1}
    />
  );
  const blocking =
    (conversationDetails?.type === "error" && !conversation) ||
    (eventsDetails?.type === "error" && chronologicalEvents.length === 0);
  const loading = !(blocking || conversation) && conversationDetails?.type !== "complete";

  if (blocking || loading)
    return (
      <>
        {title}
        <AgentConversationRecovery
          message={conversation ? m.agents_messages_load_failed() : m.agents_native_load_failed()}
          onRetry={onRetry}
          blocking={blocking}
          loading={loading}
        />
      </>
    );

  if (!conversation)
    return (
      <>
        {title}
        <View className="flex-1 items-center justify-center gap-2 bg-background px-8">
          <Text className="font-semibold text-title3">
            {m.agents_conversation_not_found_title()}
          </Text>
          <Text className="text-center text-muted-foreground text-subhead">
            {m.agents_conversation_not_found_body()}
          </Text>
        </View>
      </>
    );

  const exit = () => {
    setShareOpen(false);
    router.back();
  };
  const empty = chronologicalEvents.length === 0 && liveOnlyMessages.length === 0 && !streamId;
  const markdownSend = {
    canSend:
      canWrite &&
      providerGate.ready &&
      (!!streamId ||
        !!models.data?.models.some(
          (model) =>
            model.id === conversation.modelId && model.provider === conversation.modelProvider,
        )),
    sendText: (text: string) =>
      void sendMessage(text, []).catch((error: unknown) => {
        captureException(error);
        showToast({ title: m.agents_native_message_failed(), kind: "error" });
      }),
  };
  const transcriptLoading =
    eventsDetails?.type === "unknown" && empty && conversation.messageCount > 0;
  const turn: AgentTurnContext = {
    conversationId,
    conversationType: conversation.conversationType,
    liveById,
    anchorsFor: chat.anchorsFor,
    streaming,
    myMemberId: me?.id,
    canWrite: canWrite && providerGate.ready,
    isGenerating,
    latestTurnCompacted,
    lastUserEventId: lastUserEvent?.id,
    lastAssistantMessageId,
    reactionsEnabled,
    showAuthors: conversation.hasMultipleParticipants,
    pendingClientTool: !!pendingClientPart,
    retryPending,
    onRegenerate: regenerate,
    onContinue: continueResponse,
    onSaveEditedMessage: saveEditedMessage,
    onStop:
      streamId && canWrite && runStartedByMe
        ? () => void stopGeneration().catch(captureException)
        : undefined,
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      enabled={inScreenKeyboard}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      {title}
      <AgentConversationToolbar
        conversation={conversation}
        isOwner={isOwner}
        canRename={!isGenerating}
        canCompact={
          AGENT_CAPABILITIES[conversation.conversationType].compact &&
          canWrite &&
          providerGate.ready &&
          chronologicalEvents.length > 0 &&
          !!conversation.modelId
        }
        onShare={() => setShareOpen(true)}
        onOpenPanel={panel.enabled ? () => panel.setOpen(true) : undefined}
        onCompact={compact}
        onDeleted={exit}
      />
      <View ref={rootRef} onLayout={measureOffset} className="flex-1">
        <AgentReviewScope panel={panel}>
          <AgentConversationPanel panel={panel} title={conversation.title ?? noun.title}>
            <AgentMarkdownSendContext.Provider value={markdownSend}>
              <AgentSessionContext.Provider value={conversationId}>
                <AgentTranscript
                  events={chronologicalEvents}
                  turn={turn}
                  window={transcriptWindow}
                  onRetry={onRetry}
                  transcriptError={
                    conversationDetails?.type === "error" || eventsDetails?.type === "error"
                  }
                  messageId={messageId}
                  liveMessages={chat.messages}
                  streamId={streamId}
                  bottomInset={footerHeight}
                  loading={transcriptLoading}
                  failedNotice={
                    !transcriptLoading &&
                    conversation.hasError &&
                    !isGenerating &&
                    !lastTurn?.failed ? (
                      <AgentFailedReply
                        lastEvent={chronologicalEvents.at(-1)}
                        turn={turn}
                        onReload={onRetry}
                      />
                    ) : undefined
                  }
                  emptyState={
                    empty && canWrite && conversation.messageCount === 0 ? (
                      <AgentStarters
                        startersHidden={!providerGate.ready}
                        onPick={(text) =>
                          setPrefill((current) => ({ text, revision: current.revision + 1 }))
                        }
                      />
                    ) : undefined
                  }
                />
              </AgentSessionContext.Provider>
            </AgentMarkdownSendContext.Provider>
          </AgentConversationPanel>
          <AgentFloatingFooter
            keyboardShown={keyboardShown && inScreenKeyboard}
            onHeight={setFooterHeight}
          >
            <AgentConversationFooter
              conversation={conversation}
              conversationId={conversationId}
              queuedMessages={queuedMessages}
              models={models}
              myUserId={me?.userId}
              canWrite={canWrite}
              shared={!isOwner}
              providerReady={providerGate.ready}
              providerBlock={providerGate.blockedBy}
              staleProviders={providerGate.staleProviders}
              isGenerating={isGenerating}
              stopping={stopping}
              streamId={streamId}
              prefill={prefill}
              clientTool={clientTool}
              onClientTool={respondClientTool}
              onSend={sendMessage}
              onSteer={steerMessage}
              onStop={
                streamId && canWrite && runStartedByMe
                  ? () => void stopGeneration().catch(captureException)
                  : undefined
              }
              queueError={queueDetails?.type === "error"}
              streamFailed={!!chat.error}
              turnFailed={retryPending && !regenerating}
              onRetryQueue={onRetry}
              onReconnect={() => void chat.resumeStream().catch(reportStreamFailure)}
              onRetryTurn={() => void retry().catch(reportStreamFailure)}
            />
          </AgentFloatingFooter>
        </AgentReviewScope>
      </View>
      <AgentShareSheet
        conversationId={conversationId}
        conversation={conversation}
        myMemberId={me?.id}
        canEdit={isOwner}
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
        onLeft={exit}
      />
    </KeyboardAvoidingView>
  );
};
