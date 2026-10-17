import type { ReactionGroup } from "@/components/reactions/reactionActors";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { useMemo } from "react";
import { Pressable, View } from "react-native";
import { MomentEmoji } from "@/components/chat/tray/MomentEmoji";
import { useReactionInfo } from "@/components/reactions/useReactionLabel";
import { haptics } from "@/lib/haptics";

export const REACTION_GROUP_RAIL_HEIGHT = 61;

const RAIL_EMOJI_SIZE = 24;

const RAIL_PADDING = { paddingHorizontal: 12, paddingVertical: 8 };

const TAB_SHAPE = { borderCurve: "continuous" } as const;

const DELETED_EMOJI = { opacity: 0.5 };

const TAB_SPACING = { gap: 4 } as const;

const TAB_WIDTH_ESTIMATE = 64;

interface RailTabProps {
  group: ReactionGroup;
  selected: boolean;
  onSelect: (emoji: string) => void;
}

const RailTab = ({ group, selected, onSelect }: RailTabProps) => {
  const { label, deleted } = useReactionInfo(group.emoji);
  const count = group.actors.length;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={m.composer_reaction_label({
        label,
        countText: m.composer_reaction_count({ count }),
      })}
      onPress={() => {
        if (selected) return;

        haptics.select();
        onSelect(group.emoji);
      }}
      className={cn(
        "min-h-11 flex-row items-center gap-1.5 rounded-lg px-3",
        selected ? "bg-muted" : "active:bg-muted/60",
      )}
      style={TAB_SHAPE}
    >
      <View style={deleted ? DELETED_EMOJI : undefined}>
        <MomentEmoji emoji={group.emoji} size={RAIL_EMOJI_SIZE} />
      </View>
      <Text className="font-medium font-sans text-muted-foreground text-sm tabular-nums">
        {count}
      </Text>
    </Pressable>
  );
};

export interface ReactionGroupRailProps {
  groups: ReadonlyArray<ReactionGroup>;
  selected: string;
  onSelect: (emoji: string) => void;
}

export const ReactionGroupRail = ({ groups, selected, onSelect }: ReactionGroupRailProps) => {
  const tabInputs = useMemo(() => ({ selected, onSelect }), [selected, onSelect]);
  const selectedIndex = Option.getOrElse(
    Array.findFirstIndex(groups, (group) => group.emoji === selected),
    () => 0,
  );

  return (
    <View
      className="border-border border-b"
      style={{ height: REACTION_GROUP_RAIL_HEIGHT }}
      testID="reactionGroupRail"
    >
      <LegendList
        horizontal
        data={groups}
        extraData={tabInputs}
        keyExtractor={(group) => group.emoji}
        estimatedItemSize={TAB_WIDTH_ESTIMATE}
        recycleItems
        initialScrollIndex={selectedIndex > 0 ? selectedIndex : undefined}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={RAIL_PADDING}
        columnWrapperStyle={TAB_SPACING}
        renderItem={({ item }) => (
          <RailTab group={item} selected={item.emoji === selected} onSelect={onSelect} />
        )}
      />
    </View>
  );
};
