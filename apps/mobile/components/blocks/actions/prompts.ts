import type { ConfirmSpec } from "@reintersect/tiptap/isomorphic/blockUi";
import { m } from "@reintersect/copy/messages";
import * as Clipboard from "expo-clipboard";
import { AccessibilityInfo, Alert } from "react-native";
import { showToast } from "@/lib/toast";

export interface ConfirmBlockActionOptions {
  readonly confirm: ConfirmSpec;
  readonly label: string;
  readonly destructive: boolean;
}

export const confirmBlockAction = (
  { confirm, label, destructive }: ConfirmBlockActionOptions,
  onConfirm: () => void,
) =>
  Alert.alert(confirm.title, confirm.body, [
    { style: "cancel", text: m.common_actions_cancel() },
    { style: destructive ? "destructive" : "default", text: label, onPress: onConfirm },
  ]);

export const copyBlockText = (text: string) =>
  Clipboard.setStringAsync(text).then(
    () => {
      AccessibilityInfo.announceForAccessibility(m.common_status_copied());

      return true;
    },
    () => {
      showToast({ kind: "error", title: m.common_feedback_copy_failed_try_again() });

      return false;
    },
  );
