import type { ReactionChipSize } from "@/components/reactions/ReactionChip";
import type { ReactionActor, ReactionGroup } from "@/components/reactions/reactionActors";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { SmilePlus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { Icon } from "@/components/native/Icon";
import { ReactionActorsSheet } from "@/components/reactions/ReactionActorsSheet";
import { ReactionChip } from "@/components/reactions/ReactionChip";
import { groupReactionActors } from "@/components/reactions/reactionActors";
import { haptics } from "@/lib/haptics";

export interface ReactionListProps<T extends { emoji: string }> {
  reactions: readonly T[];
  actorOf: (reaction: T) => ReactionActor;
  myMemberId: string;
  onToggle: (emoji: string, isReacted: boolean) => void;
  onAdd?: () => void;
  size?: ReactionChipSize;
  align?: "start" | "end";
  className?: string;
}

export const ReactionList = <T extends { emoji: string }>({
  reactions,
  actorOf,
  myMemberId,
  onToggle,
  onAdd,
  size = "regular",
  align = "start",
  className,
}: ReactionListProps<T>) => {
  const writable = useCircleWritable();
  const [actorsGroup, setActorsGroup] = useState<ReactionGroup | null>(null);
  const [actorsOpen, setActorsOpen] = useState(false);
  const groups = groupReactionActors(reactions, actorOf);

  const addReaction = writable ? onAdd : undefined;

  if (groups.length === 0 && !addReaction) {
    return null;
  }

  const showActors = (group: ReactionGroup) => {
    haptics.select();
    setActorsGroup(group);
    setActorsOpen(true);
  };

  return (
    <View
      className={cn(
        "flex-row flex-wrap items-center gap-1.5",
        align === "end" && "self-end justify-end",
        className,
      )}
    >
      {groups.map(({ emoji, actors }) => {
        const isReacted = actors.some((actor) => actor.memberId === myMemberId);

        return (
          <ReactionChip
            key={emoji}
            emoji={emoji}
            actors={actors}
            isReacted={isReacted}
            size={size}
            onPress={writable ? () => onToggle(emoji, isReacted) : undefined}
            onLongPress={() => showActors({ actors, emoji })}
          />
        );
      })}
      {addReaction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={m.common_actions_add_reaction()}
          onPress={addReaction}
          hitSlop={8}
          className={cn(
            "items-center justify-center rounded-full active:bg-muted",
            size === "compact" ? "size-7" : "size-8",
            align === "end" ? "-mr-1.5" : groups.length === 0 && "-ml-1.5",
          )}
        >
          <Icon icon={SmilePlus} size={size === "compact" ? 16 : 18} tone="secondary" />
        </Pressable>
      ) : null}
      <ReactionActorsSheet
        open={actorsOpen}
        group={actorsGroup}
        onClose={() => setActorsOpen(false)}
      />
    </View>
  );
};
