import { m } from "@reintersect/copy/messages";
import { EmojiText } from "@reintersect/ui-react-native";
import { Lock } from "lucide-react-native";
import { Pressable } from "react-native";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

interface AgentAutoShareChipProps {
  circleName: string;
  circleEmoji: string;
  shared: boolean;
  onToggle: () => void;
}

export const AgentAutoShareChip = ({
  circleName,
  circleEmoji,
  shared,
  onToggle,
}: AgentAutoShareChipProps) => (
  <Pressable
    testID="agentAutoShareChip"
    accessibilityRole="button"
    accessibilityLabel={
      shared
        ? m.agents_composer_auto_share_shared({ circle: circleName })
        : m.agents_composer_auto_share_private()
    }
    accessibilityHint={
      shared
        ? m.agents_composer_auto_share_shared_hint({ circle: circleName })
        : m.agents_composer_auto_share_private_hint({ circle: circleName })
    }
    hitSlop={6}
    onPress={() => {
      haptics.select();
      onToggle();
    }}
    className="size-8 items-center justify-center rounded-full active:bg-accent"
  >
    {shared ? (
      <EmojiText size={16}>{circleEmoji}</EmojiText>
    ) : (
      <Icon icon={Lock} size={16} tone="secondary" />
    )}
  </Pressable>
);
