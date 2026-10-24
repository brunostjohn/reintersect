import type { PickerConversation } from "./correctionOptions";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { CircleAlert, Plus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { CircleStatusGlyph } from "@/components/circles/settings/CircleStatusGlyph";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const GLYPH_SIZE = 16;

const ROW_CLASS =
  "min-h-11 flex-row items-center gap-2.5 rounded-lg px-3 py-2.5 active:bg-muted/50";

export interface PickerConversationRowProps {
  readonly option: PickerConversation;
  readonly onPick: (option: PickerConversation) => void;
}

export const PickerConversationRow = ({ option, onPick }: PickerConversationRowProps) => (
  <Pressable
    testID={`conversationPicker-${option.postId}`}
    accessibilityRole="button"
    accessibilityLabel={option.title}
    onPress={() => {
      haptics.select();
      onPick(option);
    }}
    className={ROW_CLASS}
  >
    {option.phase === null ? (
      <View style={{ width: GLYPH_SIZE, height: GLYPH_SIZE }} />
    ) : (
      <CircleStatusGlyph phase={option.phase} icon={null} size={GLYPH_SIZE} />
    )}
    <Text
      numberOfLines={1}
      className={cn(
        "min-w-0 flex-1 text-[16px] leading-5",
        option.machineTitle ? "text-muted-foreground" : "text-foreground",
      )}
    >
      {option.title}
    </Text>
  </Pressable>
);

export interface PickerNewRowProps {
  readonly onPress: () => void;
}

export const PickerNewRow = ({ onPress }: PickerNewRowProps) => (
  <Pressable
    testID="conversationPickerNew"
    accessibilityRole="button"
    accessibilityLabel={m.circle_chat_machine_picker_new()}
    onPress={() => {
      haptics.select();
      onPress();
    }}
    className={ROW_CLASS}
  >
    <Icon icon={Plus} size={GLYPH_SIZE} tone="secondary" />
    <Text numberOfLines={1} className="min-w-0 flex-1 text-[16px] text-foreground leading-5">
      {m.circle_chat_machine_picker_new()}
    </Text>
  </Pressable>
);

export const PickerFailed = () => (
  <View className="flex-row items-center justify-center gap-1.5 px-3 pt-2 pb-4">
    <Icon icon={CircleAlert} size={14} tone="secondary" />
    <Text className="text-[13px] text-muted-foreground">
      {m.circle_chat_machine_picker_failed()}
    </Text>
  </View>
);

export interface PickerEmptyProps {
  readonly searching: boolean;
}

export const PickerEmpty = ({ searching }: PickerEmptyProps) => (
  <Text className="px-3 pt-2 pb-4 text-center text-[13px] text-muted-foreground">
    {searching ? m.circle_chat_machine_picker_empty() : m.circle_chat_machine_picker_none()}
  </Text>
);
