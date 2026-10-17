import type { QuickReaction } from "./quickReactions";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Plus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";

const BUTTON_PX = 44;
const GAP_PX = 4;
const INSET_PX = 4;
const BORDER_PX = 1;
const EDGE_PX = (INSET_PX + BORDER_PX) * 2;

export const QUICK_REACTION_STRIP_HEIGHT = BUTTON_PX + EDGE_PX;

export const quickReactionStripWidth = (reactionCount: number) => {
  const buttons = reactionCount + 1;

  return BUTTON_PX * buttons + GAP_PX * (buttons - 1) + EDGE_PX;
};

const BUTTON_CLASS = "size-11 items-center justify-center rounded-full active:bg-muted/60";

export interface QuickReactionStripProps {
  readonly reactions: ReadonlyArray<QuickReaction>;
  readonly onToggle: (reaction: QuickReaction) => void;
  readonly onAdd: () => void;
}

export const QuickReactionStrip = ({ reactions, onToggle, onAdd }: QuickReactionStripProps) => (
  <View
    accessibilityRole="toolbar"
    accessibilityLabel={m.circle_chat_stream_actions_label()}
    className="flex-row items-center gap-1 self-start rounded-full border border-border bg-elevated p-1"
    style={{
      height: QUICK_REACTION_STRIP_HEIGHT,
      width: quickReactionStripWidth(reactions.length),
    }}
  >
    {reactions.map((reaction) => (
      <Pressable
        key={reaction.emoji}
        accessibilityRole="button"
        accessibilityLabel={m.video_pause_overlay_react_with({ emoji: reaction.emoji })}
        accessibilityState={{ selected: reaction.reacted }}
        className={cn(BUTTON_CLASS, reaction.reacted && "bg-muted")}
        onPress={() => onToggle(reaction)}
      >
        <Text className="text-xl">{reaction.emoji}</Text>
      </Pressable>
    ))}
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={m.common_actions_add_reaction()}
      className={BUTTON_CLASS}
      onPress={onAdd}
    >
      <Icon icon={Plus} size={20} tone="label" />
    </Pressable>
  </View>
);
