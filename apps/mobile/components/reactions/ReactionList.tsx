import type { PressableStateCallbackType, StyleProp, ViewStyle } from "react-native";
import type { ReactionChipSize } from "@/components/reactions/ReactionChip";
import type { ReactionActor } from "@/components/reactions/reactionActors";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { SmilePlus } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { byScheme } from "@/components/chat/rows/rowStyles";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { useReactionActors } from "@/components/reactions/ReactionActorsHost";
import { ReactionActorsSheet } from "@/components/reactions/ReactionActorsSheet";
import { ReactionChip } from "@/components/reactions/ReactionChip";
import { groupReactionActors } from "@/components/reactions/reactionActors";
import { useResolvedScheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";

const LIST_CLASS = "flex-row flex-wrap items-center gap-1.5";

const PRESSED = byScheme((theme) => StyleSheet.create({ add: { backgroundColor: theme.muted } }));

const styles = StyleSheet.create({
  add: { alignItems: "center", borderRadius: 9999, justifyContent: "center" },
  addCompact: { height: 28, width: 28 },
  addRegular: { height: 32, width: 32 },
  end: { alignSelf: "flex-end", justifyContent: "flex-end" },
  leadEnd: { marginRight: -6 },
  leadStart: { marginLeft: -6 },
  list: { alignItems: "center", columnGap: 6, flexDirection: "row", flexWrap: "wrap", rowGap: 6 },
});

export interface ReactionListProps<T extends { emoji: string }> {
  reactions: readonly T[];
  actorOf: (reaction: T) => ReactionActor;
  myMemberId: string;
  onToggle: (emoji: string, isReacted: boolean) => void;
  onAdd?: () => void;
  size?: ReactionChipSize;
  align?: "start" | "end";
  className?: string;
  style?: StyleProp<ViewStyle>;
  actorsKey?: string;
  rasterIcon?: boolean;
}

interface AddMargin {
  readonly align: "start" | "end";
  readonly empty: boolean;
}

const addMargin = ({ align, empty }: AddMargin) => {
  if (align === "end") return styles.leadEnd;

  return empty ? styles.leadStart : null;
};

export const ReactionList = <T extends { emoji: string }>({
  reactions,
  actorOf,
  myMemberId,
  onToggle,
  onAdd,
  size = "regular",
  align = "start",
  className,
  style,
  actorsKey,
  rasterIcon = false,
}: ReactionListProps<T>) => {
  const scheme = useResolvedScheme();
  const writable = useCircleWritable();
  const groups = groupReactionActors(reactions, actorOf);
  const reactionActors = useReactionActors({ groups, ownerKey: actorsKey });

  const addReaction = writable && onAdd ? guardMenuPress(onAdd) : undefined;

  if (groups.length === 0 && !addReaction) {
    return null;
  }

  const showActors = guardMenuPress((emoji: string) => {
    haptics.select();
    reactionActors.show(emoji);
  });

  const addStyle = ({ pressed }: PressableStateCallbackType) => [
    styles.add,
    size === "compact" ? styles.addCompact : styles.addRegular,
    addMargin({ align, empty: groups.length === 0 }),
    pressed ? PRESSED[scheme].add : null,
  ];

  const endStyle = align === "end" ? styles.end : null;
  const frame =
    className === undefined
      ? { cssInterop: false, style: [styles.list, endStyle, style] }
      : { className: cn(LIST_CLASS, align === "end" && "self-end justify-end", className), style };

  return (
    <View {...frame}>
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
            onLongPress={() => showActors(emoji)}
          />
        );
      })}
      {addReaction ? (
        <Pressable
          cssInterop={false}
          accessibilityRole="button"
          accessibilityLabel={m.common_actions_add_reaction()}
          onPress={addReaction}
          hitSlop={8}
          style={addStyle}
        >
          <Icon
            icon={SmilePlus}
            raster={rasterIcon ? "smile-plus" : undefined}
            size={size === "compact" ? 16 : 18}
            tone="secondary"
          />
        </Pressable>
      ) : null}
      {reactionActors.localSheet === null ? null : (
        <ReactionActorsSheet groups={groups} {...reactionActors.localSheet} />
      )}
    </View>
  );
};
