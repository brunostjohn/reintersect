import type { JSONContent } from "@tiptap/core";
import type { ChatMessage } from "@/components/dms/dmContext";
import { m } from "@reintersect/copy/messages";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { BlockRow } from "@/components/blocks/host/rowHost";
import { DayDivider } from "@/components/dms/DayDivider";
import { useDM } from "@/components/dms/dmContext";
import { NewMessageDivider } from "@/components/dms/NewMessageDivider";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { startOfDay } from "@/components/notifications/inboxTime";
import { ReactionList } from "@/components/reactions/ReactionList";
import { memberReactionActor } from "@/components/reactions/reactionActors";
import { clockTime } from "@/lib/calendarTime";
import { useMyMemberId } from "@/lib/member";
import { memberDisplayName } from "@/lib/people";

export type DMMessageReaction = ChatMessage["reactions"][number];

const GROUP_WINDOW_MS = 300_000;

const ENTERING_ANIMATION_MAX_AGE_MS = 5000;

const BODY_INSET_PX = 76;

const startsDay = (earlier: ChatMessage | undefined, later: ChatMessage) =>
  earlier === undefined || startOfDay(earlier.createdAt) !== startOfDay(later.createdAt);

const shareGroup = (earlier: ChatMessage | undefined, later: ChatMessage | undefined) => {
  if (earlier === undefined || later === undefined || startsDay(earlier, later)) return false;
  const elapsed = later.createdAt - earlier.createdAt;
  return earlier.fromMemberId === later.fromMemberId && elapsed >= 0 && elapsed <= GROUP_WINDOW_MS;
};

const dmReactionActor = (reaction: DMMessageReaction) => ({
  ...memberReactionActor(reaction),
  emoji: reaction.emoji,
});

export interface MessageGroupProps {
  message: ChatMessage;
  olderMessage: ChatMessage | undefined;
  newerMessage: ChatMessage | undefined;
  showNewDivider: boolean;
  highlighted?: boolean;
}

export const MessageGroup = ({
  message,
  olderMessage,
  newerMessage,
  showNewDivider,
  highlighted = false,
}: MessageGroupProps) => {
  const { toggleReaction, messageMenuItems } = useDM();
  const myMemberId = useMyMemberId();

  const startsGroup = showNewDivider || !shareGroup(olderMessage, message);
  const endsGroup = !shareGroup(message, newerMessage);
  const hasReactions = message.reactions.length > 0;
  const name = memberDisplayName(message.fromMember?.user);

  const attribution =
    message.fromMemberId === myMemberId
      ? m.mobile_dms_messagegroup_your_message()
      : m.mobile_dm_message_from({ name });

  const [freshIncoming] = useState(
    () =>
      message.fromMemberId !== myMemberId &&
      Date.now() - message.createdAt < ENTERING_ANIMATION_MAX_AGE_MS,
  );

  return (
    <Animated.View
      entering={freshIncoming ? FadeInDown.duration(200) : undefined}
      className={cn(endsGroup && "pb-1", highlighted && "bg-brand-500/10")}
    >
      {startsDay(olderMessage, message) ? <DayDivider timestamp={message.createdAt} /> : null}
      {showNewDivider ? <NewMessageDivider /> : null}
      <NativeContextMenu items={messageMenuItems(message)}>
        <View
          accessible
          accessibilityHint={m.mobile_dm_message_actions_hint({ attribution })}
          className={cn("flex-row gap-3 px-4", startsGroup ? "pt-3" : "pt-0.5")}
        >
          {startsGroup ? (
            <AvatarWrapper memberId={message.fromMemberId} className="size-8" />
          ) : (
            <View className="w-8" />
          )}
          <View className="min-w-0 flex-1">
            {startsGroup ? (
              <View className="flex-row items-baseline gap-1.5">
                <Text className="shrink font-semibold text-subhead" numberOfLines={1}>
                  {name}
                </Text>
                <Text className="text-footnote text-muted-foreground tabular-nums">
                  {clockTime(message.createdAt)}
                </Text>
                {message.editedAt ? (
                  <Text className="text-footnote text-muted-foreground">
                    {m.sidebar_chrome_edited_label()}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <BlockRow rowKey={message.id} inset={BODY_INSET_PX} blocks={message.integrationBlocks}>
              <TiptapContent content={message.content as JSONContent} textClassName="text-body" />
            </BlockRow>
          </View>
        </View>
      </NativeContextMenu>
      {hasReactions ? (
        <ReactionList
          className="pt-1 pr-4 pl-[60px]"
          reactions={message.reactions}
          actorOf={dmReactionActor}
          myMemberId={myMemberId}
          onToggle={(emoji: string, isReacted: boolean) =>
            toggleReaction(message, emoji, isReacted)
          }
        />
      ) : null}
    </Animated.View>
  );
};
