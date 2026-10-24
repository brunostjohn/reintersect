import type { ConversationPublicLinkKind } from "@/components/circleChat/views/shared/useConversationPublicLinks";
import type { ConversationListItem, ConversationRowActions } from "./types";
import type { ArmedRowMenu } from "./useConversationRowMenu";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { memo } from "react";
import { Pressable, View } from "react-native";
import { showsStatus, statusChipLabel } from "@/components/chat/rows/statusChipLabel";
import { ConversationPeople } from "@/components/circleChat/views/shared/ConversationPeople";
import { PublicMarker } from "@/components/circleChat/views/shared/PublicMarker";
import { RowMenuButton } from "@/components/circleChat/views/shared/RowMenuButton";
import { SmartLine } from "@/components/circleChat/views/shared/SmartLine";
import { StatusGlyph } from "@/components/circleChat/views/shared/ViewGlyphs";
import { RowUpgradeScope } from "@/components/lists/rowUpgrades";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { compactTime } from "@/components/posts/compactTime";
import { MACHINE_TITLE_TONE } from "@/components/posts/conversationText";

const ROW_RADIUS = 8;

export interface ConversationRowProps {
  item: ConversationListItem;
  publicLink: ConversationPublicLinkKind | undefined;
  now: number;
  armed: ArmedRowMenu | null;
  actions: ConversationRowActions;
}

const UnreadDot = () => (
  <View className="h-5 shrink-0 justify-center">
    <View className="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300" />
  </View>
);

const ConversationRowView = ({ item, publicLink, now, armed, actions }: ConversationRowProps) => {
  const { card } = item;
  const statusShown = showsStatus(card.status);
  const statusLabel = statusChipLabel(card.status);
  const personSet = card.status.setBy.kind === "person";
  const menuItems = actions.menuItems(item, armed);
  const open = guardMenuPress(() => actions.open(card.postId));
  const arm = () => actions.arm(card.postId);

  return (
    <RowUpgradeScope>
      <View className="px-3 py-px" testID={`conversationRow-${card.postId}`}>
        <NativeContextMenu items={menuItems} previewRadius={ROW_RADIUS}>
          <Pressable
            accessible={false}
            onPressIn={arm}
            onPress={open}
            className="flex-row items-center rounded-lg py-2.5 pr-1 pl-3 active:bg-muted/40"
            style={{ borderCurve: "continuous" }}
          >
            <View className="min-w-0 flex-1 gap-1">
              <View className="flex-row items-start gap-3">
                <View className="h-5 w-3.5 justify-center">
                  {statusShown ? (
                    <StatusGlyph phase={card.status.phase} icon={card.status.icon} />
                  ) : null}
                </View>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={[
                    card.title,
                    ...(statusShown ? [statusLabel] : []),
                    ...(card.unread ? [m.circle_chat_views_conversations_unread()] : []),
                  ].join(", ")}
                  onPress={open}
                  className="min-w-0 flex-1 flex-row items-start gap-2"
                >
                  <Text
                    numberOfLines={2}
                    className={cn(
                      "min-w-0 shrink text-[13px] leading-5",
                      card.unread ? "font-semibold" : "font-medium",
                      card.titleSource === "machine" ? MACHINE_TITLE_TONE : "text-foreground",
                    )}
                  >
                    {card.title}
                  </Text>
                  {publicLink === undefined ? null : (
                    <View className="h-5 justify-center">
                      <PublicMarker kind={publicLink} />
                    </View>
                  )}
                  {card.unread ? <UnreadDot /> : null}
                </Pressable>
                {statusShown ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={statusLabel}
                    accessibilityHint={m.circle_chat_status_why_label()}
                    hitSlop={6}
                    onPress={guardMenuPress(() => actions.status(card.status))}
                    className="max-w-32 shrink-0 active:opacity-70"
                    testID="conversationRowStatus"
                  >
                    <Text
                      numberOfLines={1}
                      className={cn(
                        "text-xs leading-5",
                        personSet ? "text-foreground/80" : "text-muted-foreground",
                      )}
                    >
                      {statusLabel}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <View className="flex-row items-end gap-3 pl-[26px]">
                <View className="min-w-0 flex-1">
                  <SmartLine text={card.whereStands} pending={card.linePending} />
                </View>
                <View className="h-4 shrink-0 flex-row items-center gap-1.5">
                  <ConversationPeople people={card.participants} />
                  <Text
                    className={cn(
                      "text-right text-[11px] tabular-nums",
                      card.unread ? "font-medium text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {compactTime(card.lastMessageAt, now)}
                  </Text>
                </View>
              </View>
            </View>
            <RowMenuButton
              items={menuItems}
              onOpen={arm}
              className="-ml-1.5"
              testID="conversationRowMenu"
            />
          </Pressable>
        </NativeContextMenu>
      </View>
    </RowUpgradeScope>
  );
};

export const ConversationRow = memo(ConversationRowView);
