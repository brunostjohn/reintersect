import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Stack } from "expo-router";
import { Lock } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";

export interface CircleSettingsHeadingProps {
  emoji: string;
  name: string;
  isPrivate: boolean;
}

export const CircleSettingsHeading = ({ emoji, name, isPrivate }: CircleSettingsHeadingProps) => (
  <View
    accessible
    accessibilityRole="header"
    accessibilityLabel={name}
    className="flex-row items-center gap-2 px-4 pt-6"
  >
    <Text className="text-2xl">{emoji}</Text>
    <Text numberOfLines={1} className="shrink font-semibold text-2xl tracking-[-0.6px]">
      {name}
    </Text>
    {isPrivate ? <Icon icon={Lock} size={16} tone="secondary" strokeWidth={2.25} /> : null}
  </View>
);

export const CircleSettingsToolbar = ({ onViewCircle }: { onViewCircle: () => void }) => (
  <Stack.Toolbar placement="right">
    <Stack.Toolbar.Button
      accessibilityLabel={m.settings_circle_overview_view_circle()}
      onPress={onViewCircle}
    >
      {m.settings_circle_overview_view_circle()}
    </Stack.Toolbar.Button>
  </Stack.Toolbar>
);
