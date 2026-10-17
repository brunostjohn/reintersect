/** @jsxImportSource react */

import type { PressableStateCallbackType } from "react-native";
import type {
  ChatAnchorRow as ChatAnchorRowModel,
  ChatAuthor,
} from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowFlash } from "./types";
import { m } from "@reintersect/copy/messages";
import { Pressable, Text, View } from "react-native";
import { useResolvedScheme } from "@/hooks/useTheme";
import { anchorActivity } from "./anchorActivity";
import { ChatActorAvatar } from "./ChatActorAvatar";
import { ChatActorChip } from "./ChatActorChip";
import { ChatRowReactions } from "./ChatRowReactions";
import { ChatRowSurface } from "./ChatRowSurface";
import { ChatTime } from "./ChatTime";
import { ANCHOR_SCHEMED, anchorStyles as styles } from "./chatAnchorStyles";
import { FaceStack } from "./FaceStack";
import { profileMemberId } from "./profileMember";
import { StatusChip } from "./StatusChip";

const AVATAR_SIZE = 32;

const faceKey = ({ actorId }: ChatAuthor) => actorId;

const renderFace = ({ identity }: ChatAuthor, size: number) => (
  <ChatActorAvatar identity={identity} size={size} />
);

const avatarStyle = ({ pressed }: PressableStateCallbackType) =>
  pressed ? styles.avatarPressed : styles.avatar;

const authorStyle = ({ pressed }: PressableStateCallbackType) =>
  pressed ? styles.authorPressed : styles.author;

export interface ChatAnchorRowProps {
  row: ChatAnchorRowModel;
  flash: ChatRowFlash | null;
  callbacks: ChatRowCallbacks;
  now?: number;
}

export const ChatAnchorRow = ({ row, flash, callbacks, now }: ChatAnchorRowProps) => {
  const { conversation } = row;
  const memberId = profileMemberId(row.author.identity);
  const machineTitle = conversation.titleSource === "machine";
  const pressAuthor = () => callbacks.onPressAuthor(row.author);
  const schemed = ANCHOR_SCHEMED[useResolvedScheme()];

  return (
    <ChatRowSurface
      flash={flash}
      style={styles.surface}
      testID={`chatAnchor-${conversation.conversationId}`}
    >
      <View style={styles.columns}>
        <Pressable
          accessibilityRole={memberId === null ? undefined : "button"}
          accessibilityLabel={row.author.name}
          disabled={memberId === null}
          onPress={pressAuthor}
          style={avatarStyle}
        >
          <ChatActorAvatar identity={row.author.identity} size={AVATAR_SIZE} presence />
        </Pressable>
        <View style={styles.body}>
          <View style={styles.header}>
            <Pressable disabled={memberId === null} onPress={pressAuthor} style={authorStyle}>
              <Text numberOfLines={1} lineBreakStrategyIOS="push-out" style={schemed.name}>
                {row.author.name}
              </Text>
            </Pressable>
            <ChatActorChip identity={row.author.identity} />
            <ChatTime at={row.createdAt} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.circle_chat_label_open({ title: conversation.title })}
            onPress={() => callbacks.onOpenConversation(row)}
            style={({ pressed }) => (pressed ? schemed.cardPressed : schemed.card)}
            testID="chatAnchorCard"
          >
            <View style={styles.titleLine}>
              <Text
                numberOfLines={1}
                lineBreakStrategyIOS="push-out"
                accessibilityLabel={
                  machineTitle
                    ? `${m.circle_chat_machine_written()}: ${conversation.title}`
                    : undefined
                }
                style={machineTitle ? schemed.machineTitle : schemed.title}
              >
                {conversation.title}
              </Text>
              <StatusChip
                status={conversation.status}
                size="row"
                onPress={(status) => callbacks.onPressStatus(status, conversation.conversationId)}
                className="ml-auto max-w-48 shrink-0"
              />
            </View>
            {row.openingText.trim() === "" ? null : (
              <Text numberOfLines={2} lineBreakStrategyIOS="push-out" style={schemed.opening}>
                {row.openingText}
              </Text>
            )}
            <View style={styles.footer}>
              <Text numberOfLines={1} lineBreakStrategyIOS="push-out" style={schemed.activity}>
                {anchorActivity({
                  replyCount: row.replyCount,
                  lastReplyAt: row.lastReplyAt,
                  now: now ?? Date.now(),
                })}
              </Text>
              {row.repliers.length > 0 ? (
                <FaceStack
                  faces={row.repliers}
                  keyOf={faceKey}
                  renderFace={renderFace}
                  style={styles.faces}
                />
              ) : null}
            </View>
          </Pressable>
          <ChatRowReactions
            groups={row.reactions}
            onToggle={(emoji, reacted) => callbacks.onToggleReaction(row, emoji, reacted)}
            onAdd={() => callbacks.onAddReaction(row)}
          />
        </View>
      </View>
    </ChatRowSurface>
  );
};
