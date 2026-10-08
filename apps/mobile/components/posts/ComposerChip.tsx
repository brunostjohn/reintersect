import type { ReactNode } from "react";
import { Text } from "@reintersect/ui-react-native";
import { X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const CHIP_RADIUS = 16;

interface ChipLabelProps {
  label: string;
  accessibilityLabel?: string;
  leading?: ReactNode;
  onPress?: () => void;
}

const ChipLabel = ({ label, accessibilityLabel, leading, onPress }: ChipLabelProps) => {
  const content = (
    <>
      {leading ? <View className="mr-1.5">{leading}</View> : null}
      <Text
        numberOfLines={1}
        accessibilityLabel={accessibilityLabel}
        className="shrink text-muted-foreground text-xs tabular-nums"
      >
        {label}
      </Text>
    </>
  );

  return onPress ? (
    <Pressable
      onPress={() => {
        haptics.select();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      className="min-h-8 shrink flex-row items-center pl-2.5 active:opacity-60"
    >
      {content}
    </Pressable>
  ) : (
    <View className="min-h-8 shrink flex-row items-center pl-2.5">{content}</View>
  );
};

export interface ComposerChipProps extends ChipLabelProps {
  testID: string;
  removeTestID: string;
  removeLabel: string;
  onRemove: () => void;
}

export const ComposerChip = ({
  testID,
  removeTestID,
  removeLabel,
  onRemove,
  ...labelProps
}: ComposerChipProps) => (
  <View testID={testID} className="max-w-full self-start">
    <GlassSurface radius={CHIP_RADIUS}>
      <View className="min-h-8 flex-row items-center">
        <ChipLabel {...labelProps} />
        <Pressable
          testID={removeTestID}
          onPress={() => {
            haptics.select();
            onRemove();
          }}
          accessibilityLabel={removeLabel}
          accessibilityRole="button"
          hitSlop={8}
          className="h-8 w-7 items-center justify-center active:opacity-60"
        >
          <Icon icon={X} size={14} tone="secondary" />
        </Pressable>
      </View>
    </GlassSurface>
  </View>
);
