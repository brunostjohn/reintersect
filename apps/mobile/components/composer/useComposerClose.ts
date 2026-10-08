import type { Href } from "expo-router";
import { m } from "@reintersect/copy/messages";
import { useNavigation, useRouter } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { useRef } from "react";
import { Alert } from "react-native";
import { showToast } from "@/lib/toast";

export interface UseComposerCloseOptions {
  readonly savedDraft: boolean;
  readonly hasContent: boolean;
  readonly edited: boolean;
  readonly busy: boolean;
  readonly uploading: boolean;
  readonly uploadFailed: boolean;
  readonly onSaveDraft: () => Promise<boolean>;
  readonly onDiscard: () => void;
}

export const useComposerClose = ({
  savedDraft,
  hasContent,
  edited,
  busy,
  uploading,
  uploadFailed,
  onSaveDraft,
  onDiscard,
}: UseComposerCloseOptions) => {
  const navigation = useNavigation();
  const router = useRouter();
  const leavingRef = useRef(false);
  const guarded = savedDraft ? edited : hasContent;

  usePreventRemove(guarded && !busy, ({ data }) => {
    const leave = () => {
      leavingRef.current = true;
      navigation.dispatch(data.action);
    };
    const saveThenLeave = () => {
      void onSaveDraft().then((saved) => {
        if (saved) leave();
      });
    };

    if (leavingRef.current) {
      navigation.dispatch(data.action);
      return;
    }

    if (savedDraft) {
      if (uploading) {
        showToast({ kind: "error", title: m.composer_close_blocked_uploading() });
        return;
      }
      saveThenLeave();
      return;
    }

    const discard = {
      onPress: () => {
        onDiscard();
        leave();
      },
      style: "destructive" as const,
      text: m.composer_close_prompt_discard(),
    };
    const keepEditing = { style: "cancel" as const, text: m.common_actions_cancel() };

    if (uploading) {
      Alert.alert(m.mobile_composer_close_uploading_title(), m.composer_close_prompt_uploading(), [
        discard,
        keepEditing,
      ]);
      return;
    }

    const description = uploadFailed
      ? m.mobile_composer_close_failed_uploads()
      : m.composer_close_prompt_description();

    Alert.alert(m.composer_close_prompt_title(), description, [
      { onPress: saveThenLeave, text: m.common_actions_save() },
      discard,
      keepEditing,
    ]);
  });

  const leaveTo = (path: Href) => {
    leavingRef.current = true;
    router.replace(path);
  };

  return { leaveTo };
};
