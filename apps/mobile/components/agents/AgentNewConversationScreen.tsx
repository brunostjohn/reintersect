import type { ConversationType } from "@reintersect/database/browser";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { conversationTypeAllowsProvider } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { AgentAutoShareChip } from "@/components/agents/AgentAutoShareChip";
import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentFloatingFooter } from "@/components/agents/AgentFloatingFooter";
import { AgentPrompt } from "@/components/agents/AgentPrompt";
import { AgentProviderNotice, isProviderBlocked } from "@/components/agents/AgentProviderNotice";
import { AgentRunSettings } from "@/components/agents/AgentRunSettings";
import { AgentStarters } from "@/components/agents/AgentStarters";
import { GlassSurface } from "@/components/GlassButton";
import { modelMenuStatus } from "@/components/models/ModelPicker";
import { Presence } from "@/components/native/Presence";
import { useAgentKindSelection } from "@/hooks/agents/useAgentKindSelection";
import { useAgentModelProviderGate } from "@/hooks/agents/useAgentModelProviderGate";
import { useDraftAutoShare } from "@/hooks/agents/useDraftAutoShare";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useModalKeyboardOffset } from "@/hooks/useModalKeyboardOffset";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { buildGenerationArgs } from "@/lib/agents/generation";
import {
  type AgentModelSelection,
  readAgentModelSelection,
  saveAgentModelSelection,
  useAgentModels,
} from "@/lib/agents/model";
import { auth } from "@/lib/auth";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

interface Prefill {
  text: string;
  revision: number;
}

const useModelSelection = (agent: ConversationType) => {
  const models = useAgentModels();
  const { data: session } = auth.useSession();
  const userId = session?.user.id;
  const orgId = session?.session.activeOrganizationId ?? undefined;
  const [selected, setSelected] = useState<Partial<Record<ConversationType, AgentModelSelection>>>(
    {},
  );
  const available = useMemo(
    () =>
      (models.data?.models ?? []).filter((model) =>
        conversationTypeAllowsProvider(agent, model.provider),
      ),
    [models.data?.models, agent],
  );
  const remembered = useMemo(
    () => readAgentModelSelection(available, { userId, orgId, conversationType: agent }),
    [available, userId, orgId, agent],
  );

  const choose = (next: AgentModelSelection) => {
    setSelected((current) => ({ ...current, [agent]: next }));
    if (
      userId &&
      orgId &&
      !saveAgentModelSelection(next, { userId, orgId, conversationType: agent })
    ) {
      showToast({ title: m.mobile_agent_model_preference_save_failed(), kind: "error" });
    }
  };

  return { models, available, userId, orgId, selection: selected[agent] ?? remembered, choose };
};

const AgentNewConversationBody = () => {
  const router = useRouter();
  const zero = useZero();
  const noun = useAgentNoun();
  const { prompt } = useLocalSearchParams<{ prompt?: string }>();
  const [prefill, setPrefill] = useState<Prefill>({
    text: typeof prompt === "string" ? prompt : "",
    revision: 0,
  });
  const [footerHeight, setFooterHeight] = useState(0);
  const headerHeight = useSettledHeaderHeight();
  const scrollRef = useRef<ScrollView>(null);
  const { keyboardShown, keyboardVerticalOffset, measureOffset, rootRef } =
    useModalKeyboardOffset();
  const kind = useAgentKindSelection();
  const { models, available, userId, orgId, selection, choose } = useModelSelection(kind.agent);
  const model = selection?.model;
  const providerGate = useAgentModelProviderGate(model?.provider, kind.agent);
  const autoShare = useDraftAutoShare();

  const startConversation = async (text: string, attachmentIds: string[]) => {
    if (!(model && providerGate.ready)) throw new Error("Agent model unavailable");
    const id = createId();
    const outcome = observeMutation(() =>
      zero.mutate(
        mutators.ai.startGeneration(
          buildGenerationArgs({
            conversationId: id,
            conversationType: kind.agent,
            model,
            reasoningEffort: selection?.reasoningEffort,
            text,
            attachmentIds,
            autoShare: autoShare.intent,
          }),
        ),
      ),
    );
    if (!(await outcome.applied)) throw new Error("Agent conversation was not started");
    void outcome.confirmed.then((confirmed) => {
      if (!confirmed) showToast({ kind: "error", title: m.palette_start_agent_chat_failed() });
    });
    router.replace({ pathname: "/agent/[id]", params: { id } });
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      <Stack.Screen options={{ title: noun.title }} />
      <View ref={rootRef} onLayout={measureOffset} className="flex-1">
        <ScrollView
          ref={scrollRef}
          testID="agentNewConversation"
          onLayout={() => {
            if (keyboardShown) scrollRef.current?.scrollToEnd({ animated: true });
          }}
          contentInsetAdjustmentBehavior="never"
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="grow justify-end px-4"
          contentContainerStyle={{
            paddingTop: headerHeight + 12,
            paddingBottom: footerHeight + 24,
          }}
          scrollIndicatorInsets={{ top: headerHeight, bottom: footerHeight }}
        >
          <AgentStarters
            startersHidden={!providerGate.displayReady}
            onPick={(text) => setPrefill((current) => ({ text, revision: current.revision + 1 }))}
          />
        </ScrollView>
        <AgentFloatingFooter keyboardShown={keyboardShown} onHeight={setFooterHeight}>
          <Presence
            value={isProviderBlocked(providerGate.blockedBy) ? providerGate.blockedBy : null}
            variant="glass"
          >
            {(blockedBy) => (
              <View className="px-3 pt-1 pb-2">
                <GlassSurface radius={26}>
                  <AgentProviderNotice
                    composer
                    blockedBy={blockedBy}
                    requiredProvider={model?.provider}
                    staleProviders={providerGate.staleProviders}
                    agent={kind.agent}
                  />
                </GlassSurface>
              </View>
            )}
          </Presence>
          {userId && orgId && !isProviderBlocked(providerGate.blockedBy) ? (
            <AgentPrompt
              key={`${userId}:${orgId}:${prefill.revision}`}
              draftKey={`agent:${userId}:${orgId}:new:files`}
              initialText={prefill.text}
              busy={!(model && providerGate.ready)}
              onSend={startConversation}
              leading={
                autoShare.circle ? (
                  <AgentAutoShareChip
                    circleName={autoShare.circle.name}
                    circleEmoji={autoShare.circle.emoji}
                    shared={!autoShare.keepsPrivate}
                    onToggle={autoShare.toggle}
                  />
                ) : null
              }
              modelMenu={
                <AgentRunSettings
                  agent={kind.agent}
                  agents={
                    kind.flagEnabled
                      ? {
                          availability: kind.availability,
                          onSelect: kind.select,
                          onConnect: kind.connect,
                        }
                      : undefined
                  }
                  status={modelMenuStatus(models)}
                  models={available}
                  model={model}
                  efforts={model?.reasoningEfforts ?? []}
                  effort={selection?.reasoningEffort}
                  onSelectModel={(next) =>
                    choose({
                      model: next,
                      reasoningEffort: next.defaultReasoningEffort ?? next.reasoningEfforts?.[0],
                    })
                  }
                  onSelectEffort={(reasoningEffort) => {
                    if (model) choose({ model, reasoningEffort });
                  }}
                  onRetry={() => void models.refetch()}
                />
              }
            />
          ) : null}
        </AgentFloatingFooter>
      </View>
    </KeyboardAvoidingView>
  );
};

export const AgentNewConversationScreen = () => (
  <AgentFeatureGate>
    <AgentNewConversationBody />
  </AgentFeatureGate>
);
