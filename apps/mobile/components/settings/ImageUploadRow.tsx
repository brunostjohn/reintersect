import type { ReactNode } from "react";
import { Upload } from "lucide-react-native";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";

interface ImageUploadRowProps {
  testID: string;
  accessibilityLabel: string;
  onPress: () => void;
  disabled: boolean;
  pending: boolean;
  showBadge?: boolean;
  preview: ReactNode;
  children?: ReactNode;
}

export const ImageUploadRow = ({
  testID,
  accessibilityLabel,
  onPress,
  disabled,
  pending,
  showBadge = true,
  preview,
  children,
}: ImageUploadRowProps) => (
  <View className="mx-4 mt-6 flex-row items-center gap-4">
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className="active:opacity-70"
    >
      {preview}
      {showBadge ? (
        <View className="absolute -right-2 -bottom-2 size-8 items-center justify-center rounded-full bg-muted">
          {pending ? (
            <ActivityIndicator size="small" />
          ) : (
            <Icon icon={Upload} size={16} tone="label" />
          )}
        </View>
      ) : null}
    </Pressable>
    {children === undefined ? null : <View className="min-w-0 flex-1">{children}</View>}
  </View>
);
