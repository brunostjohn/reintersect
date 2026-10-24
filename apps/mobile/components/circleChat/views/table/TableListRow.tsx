import type { StatusChip as StatusChipModel } from "@/components/chat/model/types";
import type { TableItem } from "./tableItem";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { memo } from "react";
import { Pressable, View } from "react-native";
import { StatusChip } from "@/components/chat/rows/StatusChip";
import { showsStatus } from "@/components/chat/rows/statusChipLabel";
import { ConversationPeople } from "@/components/circleChat/views/shared/ConversationPeople";
import { SmartLine } from "@/components/circleChat/views/shared/SmartLine";
import { StatusGlyph } from "@/components/circleChat/views/shared/ViewGlyphs";
import { compactTime } from "@/components/posts/compactTime";
import { MACHINE_TITLE_TONE } from "@/components/posts/conversationText";

export interface TableListRowProps {
  item: TableItem;
  now: number;
  onOpen: (postId: string) => void;
  onStatus: (status: StatusChipModel) => void;
}

const TableListRowView = ({ item, now, onOpen, onStatus }: TableListRowProps) => {
  const { card, decisionTitle } = item;

  return (
    <Pressable
      testID={`tableRow-${card.postId}`}
      accessible={false}
      onPress={() => onOpen(card.postId)}
      className="mx-3 gap-1 rounded-md px-2.5 py-2.5 active:bg-muted/50"
      style={{ borderCurve: "continuous" }}
    >
      <View className="flex-row items-start gap-3">
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={card.title}
          onPress={() => onOpen(card.postId)}
          className="min-w-0 flex-1"
        >
          <Text
            numberOfLines={2}
            className={cn(
              "font-medium text-[13px] leading-5",
              card.titleSource === "machine" ? MACHINE_TITLE_TONE : "text-foreground",
            )}
          >
            {card.title}
          </Text>
        </Pressable>
        {showsStatus(card.status) ? (
          <View className="h-5 max-w-36 shrink-0 justify-center">
            <StatusChip status={card.status} size="line" onPress={onStatus} />
          </View>
        ) : null}
      </View>
      <View className="flex-row items-end gap-3">
        <View className="min-w-0 flex-1 gap-1">
          <SmartLine text={card.whereStands} pending={false} />
          {decisionTitle === null ? null : (
            <View
              accessible
              accessibilityLabel={`${m.circle_chat_views_table_decision()}: ${decisionTitle}`}
              className="min-w-0 flex-row items-center gap-1.5"
            >
              <StatusGlyph phase="decided" size={12} />
              <Text numberOfLines={1} className="min-w-0 shrink text-muted-foreground text-xs">
                {decisionTitle}
              </Text>
            </View>
          )}
        </View>
        <View className="h-4 shrink-0 flex-row items-center gap-2">
          <ConversationPeople people={card.participants} />
          <Text className="text-right text-[11px] text-muted-foreground tabular-nums">
            {compactTime(card.lastMessageAt, now)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
};

export const TableListRow = memo(TableListRowView);
