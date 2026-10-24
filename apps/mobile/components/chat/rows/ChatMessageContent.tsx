/** @jsxImportSource react */
import type { ChatMessageRow, ConversationLabel } from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowSlots } from "./types";
import { m } from "@reintersect/copy/messages";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { Text } from "@reintersect/ui-react-native";
import { StyleSheet, View } from "react-native";
import { BlockRow } from "@/components/blocks/host/rowHost";
import { CHAT_SIZE } from "@/components/chat/model/chatSize";
import { AttachmentTray } from "@/components/chat/tray/AttachmentTray";
import { useListRowKey } from "@/lib/lists/listRowKey";
import { ChatPublicLinkMarker } from "./ChatPublicLinkMarker";
import { ChatRowReactions } from "./ChatRowReactions";
import { ChatRunCard } from "./ChatRunCard";
import { FILL_ROW } from "./rowStyles";
import { runCardNeeded } from "./runCard";

const GIF_MAX_WIDTH = 320;
const BODY_TEXT_CLASS = "font-sans text-sm text-foreground leading-[21px]";

const styles = StyleSheet.create({
  body: { ...FILL_ROW, minWidth: 0 },
  gifBody: { ...FILL_ROW, maxWidth: GIF_MAX_WIDTH, minWidth: 0 },
  line: { alignItems: "flex-start", columnGap: 8, flexDirection: "row", minWidth: 0, rowGap: 8 },
  publicLink: { alignSelf: "flex-start", marginTop: 4 },
  slot: { marginTop: 4 },
  tray: { marginTop: 6 },
});

export interface ChatMessageContentProps {
  row: ChatMessageRow;
  grouped: boolean;
  chip: ConversationLabel | null;
  publicLinked: boolean;
  callbacks: ChatRowCallbacks;
  slots: ChatRowSlots | undefined;
}

export const ChatMessageContent = ({
  row,
  grouped,
  chip,
  publicLinked,
  callbacks,
  slots,
}: ChatMessageContentProps) => {
  const { onOpenPublicLink } = callbacks;
  const rowKey = useListRowKey();
  const hint = slots?.renderHint?.(row);
  const extras = slots?.renderExtras?.(row);

  return (
    <>
      <View style={styles.line}>
        <View style={row.isGif ? styles.gifBody : styles.body}>
          {row.content === null ? null : (
            <BlockRow
              rowKey={rowKey}
              inset={CHAT_SIZE.gutter}
              blocks={row.integrationBlocks}
              mirrors={row.integrationBlockMirrors}
            >
              <TiptapContent content={row.content} textClassName={BODY_TEXT_CLASS} />
            </BlockRow>
          )}
          {row.editedAt === null ? null : (
            <Text className="font-sans text-muted-foreground text-xs leading-4" testID="chatEdited">
              {m.sidebar_chrome_edited_label()}
            </Text>
          )}
        </View>
        {grouped && chip !== null
          ? slots?.renderChip?.(row, { label: chip, placement: "line" })
          : null}
      </View>
      {grouped && publicLinked ? (
        <ChatPublicLinkMarker
          style={styles.publicLink}
          onPress={onOpenPublicLink === undefined ? undefined : () => onOpenPublicLink(row)}
        />
      ) : null}
      {row.run !== null && runCardNeeded(row) ? <ChatRunCard run={row.run} /> : null}
      {row.attachments.length > 0 ? (
        <View style={styles.tray}>
          <AttachmentTray items={row.attachments} messageId={row.messageId} />
        </View>
      ) : null}
      {hint ? <View style={styles.slot}>{hint}</View> : null}
      {extras ? <View style={styles.slot}>{extras}</View> : null}
      <ChatRowReactions
        groups={row.reactions}
        actorsKey={`chips:${row.messageId}`}
        onToggle={(emoji, reacted) => callbacks.onToggleReaction(row, emoji, reacted)}
        onAdd={() => callbacks.onAddReaction(row)}
      />
    </>
  );
};
