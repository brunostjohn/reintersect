import type { CustomStatusPreset } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { StatusGlyph } from "@/components/profileCard/StatusGlyph";
import { customStatusPresets, durationLabel } from "./statusChoices";

const PRESET_EMOJI_SIZE = 16;

export interface StatusPresetListProps {
  readonly onApply: (preset: CustomStatusPreset) => void;
}

export const StatusPresetList = ({ onApply }: StatusPresetListProps) => (
  <View testID="customStatusPresets">
    <Text accessibilityRole="header" className="pb-1 font-medium text-muted-foreground text-xs">
      {m.member_status_suggestions()}
    </Text>
    {customStatusPresets().map((preset) => (
      <Pressable
        key={preset.text}
        testID={`customStatusPreset-${preset.duration}`}
        accessibilityRole="button"
        accessibilityLabel={preset.text}
        accessibilityHint={durationLabel(preset.duration)}
        onPress={() => onApply(preset)}
        className="-mx-2 min-h-11 flex-row items-center gap-2.5 rounded-md px-2 active:bg-muted/50"
      >
        <View
          className="size-5 shrink-0 items-center justify-center"
          importantForAccessibility="no"
        >
          <StatusGlyph emoji={preset.emoji} size={PRESET_EMOJI_SIZE} />
        </View>
        <Text numberOfLines={1} className="min-w-0 flex-1 text-foreground text-sm">
          {preset.text}
        </Text>
        <Text className="shrink-0 pl-3 text-[13px] text-muted-foreground">
          {durationLabel(preset.duration)}
        </Text>
      </Pressable>
    ))}
  </View>
);
