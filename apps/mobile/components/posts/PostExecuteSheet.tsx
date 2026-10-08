import type { ReactNode } from "react";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useZero } from "@reintersect/database/zero/react";
import { buildDocFromText, trimJsonContent } from "@reintersect/tiptap/isomorphic";
import { Button, Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useRouter } from "expo-router";
import { createContext, useContext, useState } from "react";
import { ActivityIndicator, ScrollView } from "react-native";
import { AgentPicker } from "@/components/agents/AgentPicker";
import { AgentProviderNotice } from "@/components/agents/AgentProviderNotice";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { FormField } from "@/components/native/FormField";
import { NativeSheet } from "@/components/native/NativeSheet";
import { TextField } from "@/components/native/TextField";
import { useAgentsEnabled } from "@/components/PosthogTracker";
import {
  PostExecuteModelFields,
  useExecuteModelSelection,
} from "@/components/posts/PostExecuteModelFields";
import { useOptionalPost } from "@/components/posts/postContext";
import { useAgentKindSelection } from "@/hooks/agents/useAgentKindSelection";
import { useAgentModelProviderGate } from "@/hooks/agents/useAgentModelProviderGate";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { agentKindName } from "@/lib/agents/agentKind";
import { awaitAgentMutation } from "@/lib/agents/mutation";
import { captureMobileEvent } from "@/lib/analytics";
import { showToast } from "@/lib/toast";

type ExecuteSource = "actions_bar" | "dropdown" | "reply_menu" | "run_menu" | "nudge";

interface ExecuteRequest {
  source: ExecuteSource;
  focusReplyId?: string;
}

interface PostExecuteContextValue {
  available: boolean;
  agentName: string | undefined;
  open: (request: ExecuteRequest) => void;
}

const PostExecuteContext = createContext<PostExecuteContextValue | null>(null);

export const usePostExecute = () => {
  const value = useContext(PostExecuteContext);
  if (!value) throw new Error("usePostExecute must be used within PostExecuteProvider");
  return value;
};

export const PostExecuteProvider = ({ children }: { children: ReactNode }) => {
  const post = useOptionalPost();
  const z = useZero();
  const router = useRouter();
  const noun = useAgentNoun();
  const writable = useCircleWritable();
  const enabled = useAgentsEnabled() === true && post !== undefined && writable;
  const kind = useAgentKindSelection();
  const selection = useExecuteModelSelection(kind.agent);
  const { models, available: availableModels, model: selectedModel } = selection;
  const selectedEffort = selection.effort;
  const [request, setRequest] = useState<ExecuteRequest | null>(null);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const providerGate = useAgentModelProviderGate(selectedModel?.provider, kind.agent);

  const close = () => {
    if (!pending) setRequest(null);
  };

  const open = (next: ExecuteRequest) => {
    if (enabled && !pending) setRequest(next);
  };

  const execute = async () => {
    if (!(enabled && post && request && selectedModel && providerGate.ready) || pending) return;
    setPending(true);
    const now = Date.now();
    const conversationId = createId();
    try {
      await awaitAgentMutation(
        z.mutate(
          mutators.ai.executePost({
            postId: post.id,
            conversationId,
            participantId: createId(),
            shareId: createId(),
            systemEventId: createId(),
            eventId: createUlid(now),
            assistantMessageId: createId(),
            assistantEventId: createUlid(now + 1),
            streamId: createId(),
            startedAt: now,
            conversationType: kind.agent,
            modelProvider: selectedModel.provider,
            modelId: selectedModel.id,
            ...(selectedEffort && { reasoningEffort: selectedEffort }),
            ...(request.focusReplyId && { focusReplyId: request.focusReplyId }),
            ...(note.trim() && { note: trimJsonContent(buildDocFromText(note.trim())) }),
          }),
        ),
      );
      captureMobileEvent("post_execute_submitted", {
        post_id: post.id,
        target_circle_id: post.teamId,
        conversation_id: conversationId,
        model_id: selectedModel.id,
        model_provider: selectedModel.provider,
        agent_kind: kind.agent,
        skipped_dialog: false,
        source: request.source,
      });
      setRequest(null);
      setNote("");
      router.push({ pathname: "/agent/[id]", params: { id: conversationId } });
    } catch (error) {
      captureException(error);
      showToast({
        kind: "error",
        title: m.errors_execute_post_failed({ noun: noun.lower }),
        detail: m.common_feedback_please_try_again(),
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <PostExecuteContext.Provider
      value={{
        available: enabled,
        agentName: kind.agent === "reintersect" ? undefined : agentKindName(kind.agent),
        open,
      }}
    >
      {children}
      <NativeSheet
        visible={request !== null}
        title={request?.focusReplyId ? m.circles_execute_reply_title() : m.circles_execute_title()}
        dismissible={!pending}
        onClose={close}
        cancel={{ label: m.common_actions_cancel(), onPress: close, disabled: pending }}
        confirm={{
          label: m.circles_execute_action(),
          onPress: () => void execute(),
          disabled: !(selectedModel && providerGate.ready) || pending,
          testID: "postExecuteSubmit",
        }}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          contentContainerClassName="pb-10"
        >
          <Text className="px-4 pt-2 text-[15px] text-muted-foreground leading-[21px]">
            {request?.focusReplyId
              ? m.circles_execute_reply_description({ nounIndefinite: noun.indefinite })
              : m.circles_execute_description({ nounIndefinite: noun.indefinite })}
            {post?.team
              ? ` ${m.circles_execute_follow_along({
                  emoji: post.team.emoji ?? "",
                  name: post.team.name,
                })}`
              : null}
          </Text>
          <AgentProviderNotice
            blockedBy={providerGate.blockedBy}
            requiredProvider={selectedModel?.provider}
            staleProviders={providerGate.staleProviders}
            agent={kind.agent}
          />
          <FormField helper={m.circles_execute_note_hint()} className="mt-5">
            <TextField
              testID="postExecuteNote"
              value={note}
              onChangeText={setNote}
              editable={!pending}
              multiline
              placeholder={m.circles_execute_note_placeholder()}
              accessibilityLabel={m.circles_execute_note_placeholder()}
            />
          </FormField>
          {models.isPending && availableModels.length === 0 ? (
            <ActivityIndicator className="mt-6" />
          ) : null}
          {models.isError && availableModels.length === 0 ? (
            <Button variant="secondary" className="mx-4 mt-5" onPress={() => void models.refetch()}>
              <Text>{m.common_actions_retry()}</Text>
            </Button>
          ) : null}
          {models.isSuccess && availableModels.length === 0 ? (
            <Button
              variant="secondary"
              className="mx-4 mt-5"
              onPress={() => {
                close();
                router.push("/settings/agents/providers");
              }}
            >
              <Text>{m.agents_no_provider_connect_action()}</Text>
            </Button>
          ) : null}
          {kind.flagEnabled ? (
            <FormField label={noun.title} className="mt-5">
              <AgentPicker
                appearance="field"
                selected={kind.agent}
                availability={kind.availability}
                onSelect={kind.select}
                onConnect={(next) => {
                  close();
                  kind.connect(next);
                }}
              />
            </FormField>
          ) : null}
          <PostExecuteModelFields
            models={availableModels}
            showProviderIcon={kind.agent === "reintersect"}
            selectedModel={selectedModel}
            selectedEffort={selectedEffort}
            onSelectModel={selection.selectModel}
            onSelectEffort={selection.selectEffort}
          />
        </ScrollView>
      </NativeSheet>
    </PostExecuteContext.Provider>
  );
};
