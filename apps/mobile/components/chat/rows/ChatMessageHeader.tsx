/** @jsxImportSource react */

import type { PressableStateCallbackType } from "react-native";
import type { ChatMessageRow, ConversationLabel } from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowSlots } from "./types";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useResolvedScheme } from "@/hooks/useTheme";
import { ChatActorChip } from "./ChatActorChip";
import { ChatPublicLinkMarker } from "./ChatPublicLinkMarker";
import { ChatStatusMarker } from "./ChatStatusMarker";
import { ChatTime } from "./ChatTime";
import { profileMemberId } from "./profileMember";
import { byScheme, PRESSED_OPACITY, ROW_FONT } from "./rowStyles";

const SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    name: {
      ...ROW_FONT,
      color: theme.foreground,
      fontSize: 14,
      fontWeight: "600",
      lineHeight: 20,
    },
  }),
);

const styles = StyleSheet.create({
  author: { flexShrink: 1, minWidth: 0 },
  authorPressed: { flexShrink: 1, minWidth: 0, opacity: PRESSED_OPACITY },
  header: {
    alignItems: "center",
    columnGap: 8,
    flexDirection: "row",
    minHeight: 20,
    minWidth: 0,
    rowGap: 8,
  },
});

const authorStyle = ({ pressed }: PressableStateCallbackType) =>
  pressed ? styles.authorPressed : styles.author;

export interface ChatMessageHeaderProps {
  row: ChatMessageRow;
  chip: ConversationLabel | null;
  publicLinked: boolean;
  callbacks: ChatRowCallbacks;
  slots: ChatRowSlots | undefined;
}

export const ChatMessageHeader = ({
  row,
  chip,
  publicLinked,
  callbacks,
  slots,
}: ChatMessageHeaderProps) => {
  const scheme = useResolvedScheme();
  const memberId = profileMemberId(row.author.identity);
  const { onOpenPublicLink } = callbacks;

  return (
    <View style={styles.header} testID="chatMessageHeader">
      <Pressable
        accessibilityRole={memberId === null ? undefined : "button"}
        disabled={memberId === null}
        hitSlop={4}
        onPress={() => callbacks.onPressAuthor(row.author)}
        style={authorStyle}
      >
        <Text numberOfLines={1} lineBreakStrategyIOS="push-out" style={SCHEMED[scheme].name}>
          {row.author.name}
        </Text>
      </Pressable>
      <ChatStatusMarker memberId={memberId} />
      <ChatActorChip identity={row.author.identity} />
      <ChatTime at={row.saidAt ?? row.createdAt} />
      {publicLinked ? (
        <ChatPublicLinkMarker
          onPress={onOpenPublicLink === undefined ? undefined : () => onOpenPublicLink(row)}
        />
      ) : null}
      {chip === null ? null : slots?.renderChip?.(row, { label: chip, placement: "header" })}
    </View>
  );
};
