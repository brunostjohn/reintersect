import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import type { FileAttachment } from "@/hooks/useFileAttachments";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import {
  AgentPromptAttachButton,
  AgentPromptPhotos,
} from "@/components/agents/AgentPromptAttachButton";
import { AgentPromptAttachments } from "@/components/agents/AgentPromptAttachments";
import { AgentPromptSendControl } from "@/components/agents/AgentPromptSendControl";
import { ReviewCommentChips } from "@/components/agents/review/ReviewCommentChips";
import { hasReviewComments, useReviewComments } from "@/components/agents/review/reviewComments";
import { SEND_BUTTON_SIZE } from "@/components/editor/SendButton";
import { GlassSurface } from "@/components/GlassButton";
import { Presence } from "@/components/native/Presence";
import { useEnrichedDraft } from "@/hooks/editor/useEnrichedDraft";
import { useFileAttachments } from "@/hooks/useFileAttachments";
import { useTheme } from "@/hooks/useTheme";
import { reviewCommentBlocks } from "@/lib/agents/review/reviewPrompt";
import { haptics } from "@/lib/haptics";

const styles = StyleSheet.create({
  sendSlot: { height: SEND_BUTTON_SIZE, width: SEND_BUTTON_SIZE },
});

const uploadHint = (files: readonly FileAttachment[]) =>
  files.some((file) => file.status === "error")
    ? m.agents_composer_failed_uploads_hint()
    : m.agents_composer_uploads_unfinished_hint();

interface AgentPromptProps {
  busy?: boolean;
  queued?: boolean;
  steerByDefault?: boolean;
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
  steerByDefault = false,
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
  const draft = useEnrichedDraft({
    draftKey: `${draftKey}:text`,
    onRestore: (html) => setText(html),
  });
  const [text, setText] = useState(() => initialText || (draft.restoredHtml ?? ""));
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [photosOpen, setPhotosOpen] = useState(false);
  const sendingRef = useRef(false);
  const mounted = useRef(true);
  const files = useFileAttachments({ draftKey });
  const review = useReviewComments();
  const attachmentIds = files.files.flatMap((file) => (file.uploadId ? [file.uploadId] : []));
  const hasContent =
    text.trim().length > 0 || attachmentIds.length > 0 || hasReviewComments(review);
  const canSend = hasContent && files.ready && !busy && !sending;
  const showStop = !!onStop && !hasContent && files.files.length === 0;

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
    <View className="px-3 pt-1 pb-2">
      <View>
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
            editable={!sending}
          />
          <View className="flex-row items-center gap-1">
            <AgentPromptAttachButton
              disabled={sending}
              onPickPhotos={() => setPhotosOpen(true)}
              onPickFiles={() => void files.pickFiles().catch(captureException)}
            />
            {leading}
            <View className="min-w-0 flex-1 flex-row items-center justify-end">{modelMenu}</View>
            <View style={styles.sendSlot} />
          </View>
        </GlassSurface>
        <View className="absolute right-1.5 bottom-1.5">
          <AgentPromptSendControl
            canSend={canSend}
            sending={sending}
            queued={queued}
            steerByDefault={steerByDefault}
            showStop={showStop}
            stopping={stopping}
            onSend={() => void send()}
            onSteer={onSteer && (() => void send(onSteer))}
            onStop={() => onStop?.()}
          />
        </View>
      </View>
      <Presence value={files.ready ? null : uploadHint(files.files)}>
        {(hint) => <Text className="px-3 pt-1.5 text-footnote text-muted-foreground">{hint}</Text>}
      </Presence>
      <Presence value={failed ? m.agents_native_message_failed() : null}>
        {(message) => (
          <Text accessibilityRole="alert" className="px-3 pt-1.5 text-destructive text-footnote">
            {message}
          </Text>
        )}
      </Presence>
      <AgentPromptPhotos open={photosOpen} files={files} onClose={() => setPhotosOpen(false)} />
    </View>
  );
};
