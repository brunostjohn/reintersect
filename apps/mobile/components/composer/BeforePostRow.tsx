import type { BeforePost } from "./useBeforePost";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Brain, ChevronRight, MessageSquareText } from "lucide-react-native";
import { Pressable } from "react-native";
import { Icon } from "@/components/native/Icon";

export interface BeforePostRowProps {
  readonly beforePost: BeforePost;
  readonly onPress: () => void;
}

export const BeforePostRow = ({ beforePost, onPress }: BeforePostRowProps) => {
  const { decisions, owners, similar } = beforePost;
  const label = [
    ...(decisions.length > 0 ? [m.composer_before_post_settled()] : []),
    ...(decisions.length === 0 && owners.length > 0 ? [m.composer_before_post_people()] : []),
    ...(similar.length > 0
      ? [m.composer_similar_conversations_count({ count: similar.length })]
      : []),
  ].join(" · ");

  return (
    <Pressable
      testID="beforePostRow"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="min-h-11 flex-row items-center gap-2 px-3 active:opacity-60"
    >
      <Icon icon={decisions.length > 0 ? Brain : MessageSquareText} size={16} />
      <Text className="min-w-0 flex-1 text-subhead" numberOfLines={1}>
        {label}
      </Text>
      <Icon icon={ChevronRight} size={14} tone="tertiary" />
    </Pressable>
  );
};
