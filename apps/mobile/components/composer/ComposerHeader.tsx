import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { SheetToolbar } from "@/components/native/SheetToolbar";
import { useTheme } from "@/hooks/useTheme";

export interface ComposerPostAction {
  readonly onPress: () => void;
  readonly disabled: boolean;
}

export interface ComposerHeaderProps {
  readonly onCancel: () => void;
  readonly title?: string;
  readonly titleView?: ReactNode;
  readonly busy?: boolean;
  readonly post?: ComposerPostAction;
}

export const ComposerHeader = ({
  onCancel,
  title = m.common_labels_new_conversation(),
  titleView,
  busy = false,
  post,
}: ComposerHeaderProps) => {
  const theme = useTheme();

  return (
    <>
      <Stack.Screen
        options={{
          gestureEnabled: !busy,
          headerShown: true,
          headerStyle: { backgroundColor: theme.elevated },
          headerTransparent: false,
          headerTitle: titleView === undefined ? undefined : () => titleView,
          title,
        }}
      />
      <SheetToolbar
        cancel={{
          accessibilityLabel: m.common_a11y_close_composer(),
          disabled: busy,
          label: m.common_actions_cancel(),
          onPress: onCancel,
        }}
        confirm={
          post === undefined
            ? undefined
            : {
                disabled: post.disabled,
                icon: "arrow-up",
                label: m.mobile_composer_composerform_post_conversation(),
                onPress: post.onPress,
              }
        }
      />
    </>
  );
};
