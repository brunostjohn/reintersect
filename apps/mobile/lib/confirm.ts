import { m } from "@reintersect/copy/messages";
import { Alert } from "react-native";
import { afterMenusClose } from "@/components/menus/menuPressGuard";
import { haptics } from "@/lib/haptics";

export interface ConfirmDestructiveOptions {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
}

export const confirmDestructive = ({
  title,
  message,
  confirmLabel,
  cancelLabel = m.common_actions_cancel(),
  onConfirm,
}: ConfirmDestructiveOptions) =>
  afterMenusClose(() =>
    Alert.alert(title, message, [
      { style: "cancel", text: cancelLabel },
      {
        style: "destructive",
        text: confirmLabel,
        onPress: () => {
          haptics.warning();
          onConfirm();
        },
      },
    ]),
  );
