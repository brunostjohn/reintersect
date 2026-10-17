import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Stack } from "expo-router";
import { Lock } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";

const HEADING_FRAME = "px-4 pt-6";
const HEADING_ROW = "h-8 flex-row items-center gap-2";

export interface CircleSettingsHeadingProps {
  emoji: string;
  name: string;
  isPrivate: boolean;
}

export const CircleSettingsHeading = ({ emoji, name, isPrivate }: CircleSettingsHeadingProps) => (
  <View accessible accessibilityRole="header" accessibilityLabel={name} className={HEADING_FRAME}>
    <View className={HEADING_ROW}>
      <Text className="text-2xl">{emoji}</Text>
      <Text numberOfLines={1} className="shrink font-semibold text-2xl tracking-[-0.6px]">
        {name}
      </Text>
      {isPrivate ? <Icon icon={Lock} size={16} tone="secondary" strokeWidth={2.25} /> : null}
    </View>
  </View>
);

export const CircleSettingsHeadingPlaceholder = () => (
  <View className={HEADING_FRAME}>
    <View className={HEADING_ROW} />
  </View>
);

export interface CircleSettingsToolbarProps {
  disabled: boolean;
  onViewCircle: () => void;
}

export const CircleSettingsToolbar = ({ disabled, onViewCircle }: CircleSettingsToolbarProps) => (
  <Stack.Toolbar placement="right">
    <Stack.Toolbar.Button
      accessibilityLabel={m.settings_circle_overview_view_circle()}
      disabled={disabled}
      onPress={onViewCircle}
    >
      {m.settings_circle_overview_view_circle()}
    </Stack.Toolbar.Button>
  </Stack.Toolbar>
);
