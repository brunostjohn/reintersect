/** @jsxImportSource react */
import type { PressableStateCallbackType } from "react-native";
import type { ChatReplyTarget } from "@/components/chat/model/surface";
import type { InlineReplyTarget } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { hslWithAlpha } from "@reintersect/ui-react-native/theme";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useResolvedScheme } from "@/hooks/useTheme";
import { ChatActorAvatar } from "./ChatActorAvatar";
import { byScheme, FILL_ROW, PRESSED_OPACITY, ROW_FONT } from "./rowStyles";

const REPLY_FACE_SIZE = 16;
const CONNECTOR_STROKE = 1.5;
const CONNECTOR_RADIUS = 6;
const LINE_TEXT = { ...ROW_FONT, fontSize: 12, lineHeight: 16 } as const;

const SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    author: {
      ...LINE_TEXT,
      color: hslWithAlpha(theme.foreground, 0.8),
      flexShrink: 0,
      fontWeight: "500",
    },
    connector: {
      borderColor: hslWithAlpha(theme.mutedForeground, 0.4),
      borderLeftWidth: CONNECTOR_STROKE,
      borderTopLeftRadius: CONNECTOR_RADIUS,
      borderTopWidth: CONNECTOR_STROKE,
      height: 12,
      left: 16,
      position: "absolute",
      top: 8,
      width: 24,
    },
    snippet: { ...LINE_TEXT, color: theme.mutedForeground, flexShrink: 1, minWidth: 0 },
  }),
);

const styles = StyleSheet.create({
  jump: {
    ...FILL_ROW,
    alignItems: "center",
    columnGap: 6,
    flexDirection: "row",
    minWidth: 0,
    rowGap: 6,
  },
  jumpPressed: {
    ...FILL_ROW,
    alignItems: "center",
    columnGap: 6,
    flexDirection: "row",
    minWidth: 0,
    opacity: PRESSED_OPACITY,
    rowGap: 6,
  },
  line: {
    alignItems: "center",
    flexDirection: "row",
    height: 16,
    marginBottom: 4,
    minWidth: 0,
    paddingLeft: 44,
  },
});

const jumpStyle = ({ pressed }: PressableStateCallbackType) =>
  pressed ? styles.jumpPressed : styles.jump;

const replySnippet = (target: ChatReplyTarget) =>
  target.snippet.trim() === ""
    ? m.circle_chat_stream_reply_attachments({ count: target.attachmentCount })
    : target.snippet;

export interface ChatReplyLineProps {
  target: InlineReplyTarget;
  onPress: (target: ChatReplyTarget) => void;
}

export const ChatReplyLine = ({ target, onPress }: ChatReplyLineProps) => {
  const schemed = SCHEMED[useResolvedScheme()];

  return (
    <View style={styles.line} testID="chatReplyLine">
      <View pointerEvents="none" style={schemed.connector} />
      {target.kind === "message" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={m.circle_chat_stream_reply_jump({
            name: target.author.name,
            snippet: replySnippet(target),
          })}
          hitSlop={8}
          onPress={() => onPress(target)}
          style={jumpStyle}
        >
          <ChatActorAvatar identity={target.author.identity} size={REPLY_FACE_SIZE} />
          <Text numberOfLines={1} lineBreakStrategyIOS="push-out" style={schemed.author}>
            {target.author.name}
          </Text>
          <Text numberOfLines={1} lineBreakStrategyIOS="push-out" style={schemed.snippet}>
            {replySnippet(target)}
          </Text>
        </Pressable>
      ) : (
        <Text numberOfLines={1} lineBreakStrategyIOS="push-out" style={schemed.snippet}>
          {m.circle_chat_stream_reply_unavailable()}
        </Text>
      )}
    </View>
  );
};
