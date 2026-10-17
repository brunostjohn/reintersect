/** @jsxImportSource react */
import type {
  ChatMessageRow as ChatMessageRowModel,
  ConversationLabel,
} from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowFlash, ChatRowLookups, ChatRowSlots } from "./types";
import { Pressable, StyleSheet, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { ChatActorAvatar } from "./ChatActorAvatar";
import { ChatMessageContent } from "./ChatMessageContent";
import { ChatMessageHeader } from "./ChatMessageHeader";
import { ChatReplyLine } from "./ChatReplyLine";
import { ChatRowSurface } from "./ChatRowSurface";
import { profileMemberId } from "./profileMember";
import { FILL_ROW, pressedOpacity } from "./rowStyles";

const AVATAR_SIZE = 32;

const styles = StyleSheet.create({
  avatarColumn: { flexShrink: 0, width: 32 },
  body: { ...FILL_ROW, minWidth: 0 },
  columns: { columnGap: 12, flexDirection: "row", rowGap: 12 },
  surface: { paddingBottom: 2, paddingLeft: 16, paddingRight: 16, paddingTop: 8 },
  surfaceGrouped: { paddingBottom: 2, paddingLeft: 16, paddingRight: 16, paddingTop: 2 },
});

const bubbleCallbacks = (callbacks: ChatRowCallbacks) => ({
  ...callbacks,
  onPressAuthor: guardMenuPress(callbacks.onPressAuthor),
  onPressReplyTarget: guardMenuPress(callbacks.onPressReplyTarget),
  onToggleReaction: guardMenuPress(callbacks.onToggleReaction),
  onAddReaction: guardMenuPress(callbacks.onAddReaction),
  onOpenPublicLink: callbacks.onOpenPublicLink && guardMenuPress(callbacks.onOpenPublicLink),
});

export interface ChatMessageRowProps {
  row: ChatMessageRowModel;
  grouped: boolean;
  chip: ConversationLabel | null;
  isReplyTarget: boolean;
  flash: ChatRowFlash | null;
  callbacks: ChatRowCallbacks;
  lookups?: ChatRowLookups;
  slots?: ChatRowSlots;
}

export const ChatMessageRow = ({
  row,
  grouped,
  chip,
  isReplyTarget,
  flash,
  callbacks: rowCallbacks,
  lookups,
  slots,
}: ChatMessageRowProps) => {
  const callbacks = bubbleCallbacks(rowCallbacks);
  const publicLinked = lookups?.hasPublicLink?.(row.messageId) === true;
  const memberId = profileMemberId(row.author.identity);

  return (
    <ChatRowSurface
      flash={flash}
      highlighted={isReplyTarget}
      style={grouped ? styles.surfaceGrouped : styles.surface}
      testID={`chatMessage-${row.messageId}`}
    >
      {row.replyTo === null ? null : (
        <ChatReplyLine target={row.replyTo} onPress={callbacks.onPressReplyTarget} />
      )}
      <View style={styles.columns}>
        <View style={styles.avatarColumn}>
          {grouped ? null : (
            <Pressable
              accessibilityRole={memberId === null ? undefined : "button"}
              accessibilityLabel={row.author.name}
              disabled={memberId === null}
              onPress={() => callbacks.onPressAuthor(row.author)}
              style={pressedOpacity}
            >
              <ChatActorAvatar identity={row.author.identity} size={AVATAR_SIZE} presence />
            </Pressable>
          )}
        </View>
        <View style={styles.body}>
          {grouped ? null : (
            <ChatMessageHeader
              row={row}
              chip={chip}
              publicLinked={publicLinked}
              callbacks={callbacks}
              slots={slots}
            />
          )}
          <ChatMessageContent
            row={row}
            grouped={grouped}
            chip={chip}
            publicLinked={publicLinked}
            callbacks={callbacks}
            slots={slots}
          />
        </View>
      </View>
    </ChatRowSurface>
  );
};
