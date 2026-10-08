import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import type { FileAttachment } from "@/hooks/useFileAttachments";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { ArrowUp, ListPlus, Plus, Square } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { AgentPromptAttachments } from "@/components/agents/AgentPromptAttachments";
import { ReviewCommentChips } from "@/components/agents/review/ReviewCommentChips";
import { hasReviewComments, useReviewComments } from "@/components/agents/review/reviewComments";
import { SendButton } from "@/components/editor/SendButton";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { useEnrichedDraft } from "@/hooks/editor/useEnrichedDraft";
import { useFileAttachments } from "@/hooks/useFileAttachments";
import { useTheme } from "@/hooks/useTheme";
import { reviewCommentBlocks } from "@/lib/agents/review/reviewPrompt";
import { haptics } from "@/lib/haptics";

const uploadHint = (files: readonly FileAttachment[]) =>
  files.some((file) => file.status === "error")
    ? m.agents_composer_failed_uploads_hint()
    : m.agents_composer_uploads_unfinished_hint();

interface AgentPromptProps {
  busy?: boolean;
  queued?: boolean;
  draftKey: string;
  initialText?: string;
  leading?: ReactNode;
  modelMenu?: ReactNode;
  stopping?: boolean;
  onSend: (text: string, attachmentIds: string[], blocks?: JSONContent[]) => Promise<void>;
  onSteer?: (text: string, attachmentIds: string[], blocks?: JSONContent[]) => Promise<void>;
  onStop?: () => void;
}

export const AgentPrompt = ({
  busy = false,
  queued = false,
  draftKey,
  initialText,
  leading,
  modelMenu,
  stopping = false,
  onSend,
  onSteer,
  onStop,
}: AgentPromptProps) => {
  const theme = useTheme();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const sendingRef = useRef(false);
  const mounted = useRef(true);
  const draft = useEnrichedDraft({ draftKey: `${draftKey}:text` });
  const files = useFileAttachments({ draftKey });
  const review = useReviewComments();
  const attachmentIds = files.files.flatMap((file) => (file.uploadId ? [file.uploadId] : []));
  const hasContent =
    text.trim().length > 0 || attachmentIds.length > 0 || hasReviewComments(review);
  const canSend = draft.hydrated && hasContent && files.ready && !busy && !sending;
  const showStop = !!onStop && !hasContent && files.files.length === 0;

  useEffect(() => {
    if (draft.hydrated) setText(initialText || (draft.restoredHtml ?? ""));
  }, [draft.hydrated, draft.restoredHtml, initialText]);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const submitWithReview = async (submit: AgentPromptProps["onSend"]) => {
    const comments = review?.take() ?? [];

    try {
      await submit(text.trim(), attachmentIds, reviewCommentBlocks(comments));
    } catch (error) {
      review?.settle(comments, false);
      throw error;
    }

    review?.settle(comments, true);
  };

  const send = async (submit = onSend) => {
    if (!canSend || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setFailed(false);
    haptics.tap();
    try {
      await submitWithReview(submit);
      const cleared =
        files.storedMatches(attachmentIds) &&
        draft.clearIfUnchanged(text || undefined) &&
        files.clearStoredIfUnchanged(attachmentIds);
      if (mounted.current && cleared) {
        setText("");
        files.reset();
      }
    } catch (error) {
      captureException(error);
      if (mounted.current) setFailed(true);
    } finally {
      sendingRef.current = false;
      if (mounted.current) setSending(false);
    }
  };

  return (
    <View className="gap-1.5 px-3 pt-1 pb-2">
      {queued && onSteer && canSend ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void send(onSteer)}
          className="min-h-9 self-end justify-center px-3 active:opacity-50"
        >
          <Text className="font-medium text-footnote text-foreground">
            {m.mobile_agent_steer_response()}
          </Text>
        </Pressable>
      ) : null}
      <GlassSurface radius={26} className="px-1.5 pt-1 pb-1.5">
        <ReviewCommentChips disabled={sending} />
        <AgentPromptAttachments
          files={files.files}
          disabled={sending}
          onRemove={files.removeFile}
          onRetry={files.retryFile}
        />
        <TextInput
          testID="agentPromptInput"
          accessibilityLabel={m.common_forms_ask_anything_placeholder()}
          placeholder={m.common_forms_ask_anything_placeholder()}
          placeholderTextColor={theme.mutedForeground}
          selectionColor={theme.foreground}
          multiline
          maxLength={20_000}
          textAlignVertical="top"
          className="max-h-40 min-h-11 px-2.5 pt-2.5 pb-2 font-sans text-[16px] text-foreground"
          value={text}
          onChangeText={(value) => {
            setText(value);
            draft.reportHtml(value);
          }}
          submitBehavior="newline"
          editable={draft.hydrated && !sending}
        />
        <View className="flex-row items-center gap-1">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.agents_attachment_menu_add_attachment()}
            accessibilityState={{ disabled: sending || !draft.hydrated }}
            disabled={sending || !draft.hydrated}
            hitSlop={6}
            onPress={() => void files.pickFiles().catch(captureException)}
            className="size-8 items-center justify-center rounded-full border border-foreground/15 active:opacity-60"
          >
            <Icon icon={Plus} size={18} tone="label" />
          </Pressable>
          {leading}
          <View className="min-w-0 flex-1 flex-row items-center justify-end">{modelMenu}</View>
          {showStop ? (
            <SendButton
              testID="agentPromptStop"
              label={m.agents_composer_stop_generating()}
              icon={Square}
              iconSize={14}
              filledIcon
              disabled={stopping}
              busy={stopping}
              onPress={() => onStop?.()}
            />
          ) : (
            <SendButton
              testID="agentPromptSend"
              label={queued ? m.agents_composer_queue_message() : m.common_actions_send()}
              icon={queued ? ListPlus : ArrowUp}
              disabled={!canSend}
              busy={sending}
              onPress={() => void send()}
            />
          )}
        </View>
      </GlassSurface>
      {files.ready ? null : (
        <Text className="px-3 text-footnote text-muted-foreground">{uploadHint(files.files)}</Text>
      )}
      {failed ? (
        <Text accessibilityRole="alert" className="px-3 text-destructive text-footnote">
          {m.agents_native_message_failed()}
        </Text>
      ) : null}
    </View>
  );
};
