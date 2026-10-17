import type { RefObject } from "react";
import type { GlassSheetHandle } from "@/components/native/GlassSheet";
import type { TextReactionGroup, TextReactionGroupRow } from "@/components/textReactions/types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { useFitListHeight } from "@/components/lists/useFitListHeight";
import { GlassSheet, useGlassSheetHandle } from "@/components/native/GlassSheet";
import { ReactionChip } from "@/components/reactions/ReactionChip";
import { summarizeReactors } from "@/components/textReactions/textReactionGroups";
import { useMyMemberId } from "@/lib/member";

const STACKED_FACES = 3;
const FACE_SIZE = 24;
const FACE_STEP = 16;
const ROW_HEIGHT = 44;
const HEADER_RESERVE = 120;

const faceColumnWidth = (rows: readonly TextReactionGroupRow[]) =>
  FACE_SIZE +
  (Math.min(STACKED_FACES, Math.max(1, ...rows.map((row) => row.actors.length))) - 1) * FACE_STEP;

interface ReactionRowProps {
  row: TextReactionGroupRow;
  facesWidth: number;
}

const ReactionRow = ({ row, facesWidth }: ReactionRowProps) => {
  const myMemberId = useMyMemberId();
  const summary = summarizeReactors({ actors: row.actors, myMemberId });

  return (
    <View
      testID="textReactionRow"
      accessible
      accessibilityLabel={m.text_reactions_row_label({ summary, emoji: row.emoji })}
      className="min-h-11 flex-row items-center gap-2.5 px-4"
    >
      <ReactionChip emoji={row.emoji} actors={row.actors} isReacted={row.myReactionId !== null} />
      <View className="flex-row" style={{ width: facesWidth }}>
        {row.actors.slice(0, STACKED_FACES).map((actor, index) => (
          <View
            key={actor.id}
            className={cn("rounded-full border-2 border-popover", index > 0 && "-ml-2")}
          >
            <AvatarWrapper memberId={actor.memberId} className="size-6" />
          </View>
        ))}
      </View>
      <Text
        numberOfLines={2}
        className="min-w-0 flex-1 text-[13px] text-muted-foreground leading-5"
      >
        {summary}
      </Text>
    </View>
  );
};

interface ReactionRowsProps {
  group: TextReactionGroup;
}

const ReactionRows = ({ group }: ReactionRowsProps) => {
  const facesWidth = faceColumnWidth(group.rows);
  const list = useFitListHeight({
    estimate: group.rows.length * ROW_HEIGHT,
    reserved: HEADER_RESERVE,
  });

  return (
    <View>
      <View className="gap-1 px-4 pb-2">
        <Text accessibilityRole="header" className="font-semibold text-headline">
          {m.text_reactions_drawer_title()}
        </Text>
        <Text numberOfLines={2} className="text-[15px] text-muted-foreground leading-5">
          {m.mobile_text_reaction_quote({ text: group.anchor.exact })}
        </Text>
      </View>
      <View style={{ height: list.height }}>
        <LegendList
          data={group.rows}
          extraData={facesWidth}
          keyExtractor={(row) => row.emoji}
          estimatedItemSize={ROW_HEIGHT}
          recycleItems
          onContentSizeChange={list.onContentSizeChange}
          renderItem={({ item }) => <ReactionRow row={item} facesWidth={facesWidth} />}
        />
      </View>
    </View>
  );
};

export interface TextReactionSheetProps {
  sheetRef: RefObject<GlassSheetHandle | null>;
  group: TextReactionGroup | null;
  onDismiss: () => void;
}

export const TextReactionSheet = ({ sheetRef, group, onDismiss }: TextReactionSheetProps) => {
  const { open, close } = useGlassSheetHandle(sheetRef);

  return (
    <GlassSheet open={open} onClose={close} onDismiss={onDismiss} testID="textReactionSheet">
      {group ? <ReactionRows key={group.key} group={group} /> : null}
    </GlassSheet>
  );
};
