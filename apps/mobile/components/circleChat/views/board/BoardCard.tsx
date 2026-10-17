import type { StatusChip } from "@/components/chat/model/types";
import type { ConversationPublicLinkKind } from "@/components/circleChat/views/shared/useConversationPublicLinks";
import type { NativeMenuItem } from "@/components/native/types";
import type { BoardItem } from "./boardColumns";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { memo } from "react";
import { Pressable, View } from "react-native";
import { statusChipLabel } from "@/components/chat/rows/statusChipLabel";
import { ConversationPeople } from "@/components/circleChat/views/shared/ConversationPeople";
import { PublicMarker } from "@/components/circleChat/views/shared/PublicMarker";
import { RowMenuButton } from "@/components/circleChat/views/shared/RowMenuButton";
import { SmartLine } from "@/components/circleChat/views/shared/SmartLine";
import { KindGlyph, StatusGlyph } from "@/components/circleChat/views/shared/ViewGlyphs";
import { RowUpgradeScope } from "@/components/lists/rowUpgrades";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { compactTime } from "@/components/posts/compactTime";
import { MACHINE_TITLE_TONE } from "@/components/posts/conversationText";
import { showsWaitingChip } from "./boardColumns";

const CARD_RADIUS = 8;
const CHIP_GLYPH_SIZE = 12;

interface WaitingChipProps {
  status: StatusChip;
  onPress: (status: StatusChip) => void;
}

const WaitingChip = ({ status, onPress }: WaitingChipProps) => {
  const label = statusChipLabel({ ...status, label: null });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={m.circle_chat_status_why_label()}
      hitSlop={6}
      onPress={guardMenuPress(() => onPress(status))}
      className="h-5 min-w-0 shrink flex-row items-center gap-1 rounded-full border border-border pr-2 pl-1.5 active:opacity-70"
      testID="boardWaitingChip"
    >
      <StatusGlyph phase={status.phase} icon={status.icon} size={CHIP_GLYPH_SIZE} />
      <Text
        numberOfLines={1}
        className="min-w-0 shrink font-medium text-[11px] text-muted-foreground"
      >
        {label}
      </Text>
    </Pressable>
  );
};

export interface BoardCardActions {
  readonly menuItems: (item: BoardItem, from: string) => ReadonlyArray<NativeMenuItem>;
  readonly open: (postId: string) => void;
  readonly status: (status: StatusChip) => void;
}

export interface BoardCardProps {
  item: BoardItem;
  from: string;
  publicLink: ConversationPublicLinkKind | undefined;
  now: number;
  actions: BoardCardActions;
}

const BoardCardView = ({ item, from, publicLink, now, actions }: BoardCardProps) => {
  const { card } = item;
  const menuItems = actions.menuItems(item, from);
  const open = guardMenuPress(() => actions.open(card.postId));

  return (
    <RowUpgradeScope>
      <NativeContextMenu items={menuItems} previewRadius={CARD_RADIUS}>
        <Pressable
          testID={`boardCard-${card.postId}`}
          accessible={false}
          onPress={open}
          className="gap-1.5 rounded-lg border border-border bg-background p-2.5 active:border-foreground/15 dark:bg-muted/70"
          style={{ borderCurve: "continuous" }}
        >
          <View className="min-w-0 flex-row items-start gap-1.5">
            <View className="h-[18px] justify-center">
              <KindGlyph kind={card.kind} />
            </View>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={card.title}
              onPress={open}
              className="min-w-0 flex-1"
            >
              <Text
                numberOfLines={2}
                className={cn(
                  "font-medium text-[13px] leading-[18px]",
                  card.titleSource === "machine" ? MACHINE_TITLE_TONE : "text-foreground",
                )}
              >
                {card.title}
              </Text>
            </Pressable>
            <RowMenuButton items={menuItems} size="card" className="-my-1.5 -mr-1.5" />
          </View>
          <SmartLine text={card.whereStands} pending={card.linePending} />
          <View className="min-w-0 flex-row items-center gap-2 pt-0.5">
            {showsWaitingChip(card.status) ? (
              <WaitingChip status={card.status} onPress={actions.status} />
            ) : null}
            {publicLink === undefined ? null : <PublicMarker kind={publicLink} />}
            <View className="ml-auto shrink-0 flex-row items-center gap-2">
              <ConversationPeople people={card.participants} />
              <Text className="text-[11px] text-muted-foreground tabular-nums">
                {compactTime(card.lastMessageAt, now)}
              </Text>
            </View>
          </View>
        </Pressable>
      </NativeContextMenu>
    </RowUpgradeScope>
  );
};

export const BoardCard = memo(BoardCardView);
