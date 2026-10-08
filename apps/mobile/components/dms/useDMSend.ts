import type { NativeSyntheticEvent } from "react-native";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { getContentStatus } from "@reintersect/tiptap/isomorphic";
import { mutators } from "@reintersect/zero";
import { useRef } from "react";
import { Alert } from "react-native";
import { useDM } from "@/components/dms/dmContext";
import { appendAttachments } from "@/hooks/editor/appendAttachments";
import { useEnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import { useRestorableDraft } from "@/hooks/editor/useRestorableDraft";
import { useFileAttachments } from "@/hooks/useFileAttachments";
import { useImageAttachments } from "@/hooks/useImageAttachments";
import { useTypingBroadcast } from "@/hooks/useRealtimeActivity";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

const alertReadFailed = () =>
  Alert.alert(m.mobile_composer_read_failed_title(), m.mobile_composer_read_failed());

export const useDMSend = () => {
  const z = useZero();
  const { partnerId } = useDM();
  const typing = useTypingBroadcast({ kind: "message", memberId: partnerId });
  const composer = useEnrichedComposer();
  const attachments = useImageAttachments();
  const files = useFileAttachments();
  const draft = useRestorableDraft({ composer, files, images: attachments });
  const readingRef = useRef(false);

  const hasContent =
    !composer.isEmpty || attachments.attachments.length > 0 || files.files.length > 0;
  const canSend = hasContent && attachments.ready && files.ready;

  const readDraft = async () => {
    readingRef.current = true;
    try {
      return await composer.getContentForSubmit();
    } finally {
      readingRef.current = false;
    }
  };

  const send = async () => {
    if (!canSend || readingRef.current) return;
    const doc = await readDraft();
    if (!doc) {
      alertReadFailed();
      return;
    }

    const content = appendAttachments(doc, [
      ...attachments.buildImageNodes(),
      ...files.buildFileNodes(),
    ]);
    const status = getContentStatus(content);
    if (status.isEmpty) return;
    if (!status.ready) {
      alertReadFailed();
      return;
    }

    const restoreDraft = draft.capture(doc);
    const outcome = observeMutation(() =>
      z.mutate(
        mutators.message.create({
          content,
          conversationId: createId(),
          createdAt: Date.now(),
          id: createId(),
          reverseConversationId: createId(),
          toMemberId: partnerId,
        }),
      ),
    );

    haptics.press();
    typing.stop();
    draft.clear();

    void outcome.confirmed.then((confirmed) => {
      if (confirmed) return;
      showToast({
        detail: m.common_feedback_please_try_again(),
        kind: "error",
        title: m.mobile_dm_send_failed(),
      });
      restoreDraft();
    });
  };

  const onChangeText = (event: NativeSyntheticEvent<{ value: string }>) => {
    draft.onChangeText(event);
    if (event.nativeEvent.value.length > 0) typing.pulse();
  };

  return { attachments, canSend, composer, files, hasContent, onChangeText, send };
};
