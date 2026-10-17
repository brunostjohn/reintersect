import type { AgreedNudge } from "@/components/chat/model/cardTypes";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";

export interface AgreedNudgeMoreProps {
  others: ReadonlyArray<AgreedNudge>;
  onSelect: (postId: string) => void;
}

export const AgreedNudgeMore = ({ others, onSelect }: AgreedNudgeMoreProps) => {
  const count = others.length;

  return (
    <NativeDropdown
      label={m.circle_chat_machine_agreed_heading()}
      items={others.map((nudge) => ({
        icon: "handshake",
        label: nudge.title,
        onPress: () => onSelect(nudge.postId),
      }))}
    >
      <View
        accessibilityRole="button"
        accessibilityLabel={m.circle_chat_machine_agreed_more_label({ count })}
        hitSlop={{ top: 8, bottom: 8 }}
        className="h-4 shrink-0 items-center justify-center rounded-full bg-muted px-1.5"
        testID="agreedNudgeMore"
      >
        <Text className="font-medium font-sans text-[11px] text-muted-foreground tabular-nums leading-none">
          {m.circle_chat_machine_agreed_more({ count })}
        </Text>
      </View>
    </NativeDropdown>
  );
};
