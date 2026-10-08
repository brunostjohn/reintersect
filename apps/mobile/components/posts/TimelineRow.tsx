import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { cn, EmojiText, Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { useCompactTimeAgo } from "@/components/posts/compactTime";
import { useMyMemberId } from "@/lib/member";
import { memberDisplayName } from "@/lib/people";

export type ConversationEvent = QueryResultType<typeof queries.events.conversationEvents>[number];

const CONNECTOR_LEFT = 24.5;
const LINK_HIT_SLOP = { bottom: 12, left: 4, right: 4, top: 12 };

export interface TimelineLinks {
  linksToPrevious?: boolean;
  linksToNext?: boolean;
}

export interface TimelineRowProps extends TimelineLinks {
  event: ConversationEvent;
  tall?: boolean;
  highlighted?: boolean;
  children: ReactNode;
}

const TimelineConnector = ({ linksToPrevious = false, linksToNext = false }: TimelineLinks) => {
  if (!(linksToPrevious || linksToNext)) return null;

  return (
    <View pointerEvents="none" className="absolute inset-y-0 w-px" style={{ left: CONNECTOR_LEFT }}>
      <View className={cn("flex-1", linksToPrevious && "bg-border")} />
      <View className="h-5" />
      <View className={cn("flex-1", linksToNext && "bg-border")} />
    </View>
  );
};

export const TimelineRow = ({
  event,
  tall = false,
  highlighted = false,
  linksToPrevious,
  linksToNext,
  children,
}: TimelineRowProps) => {
  const time = useCompactTimeAgo(decodeUlidTime(event.id));

  return (
    <View testID="timelineRow" className="px-3">
      <View
        className={cn(
          "relative flex-row items-center gap-1 py-2 pr-3 pl-[17px]",
          tall && "min-h-11",
          highlighted && "rounded-xl bg-brand-500/10",
        )}
      >
        <TimelineConnector linksToPrevious={linksToPrevious} linksToNext={linksToNext} />
        <View className="min-w-0 shrink flex-row items-center gap-1">{children}</View>
        <Text
          numberOfLines={1}
          className="shrink-0 text-[13px] text-muted-foreground leading-4 tabular-nums"
        >
          {`· ${time}`}
        </Text>
      </View>
    </View>
  );
};

export const TimelineText = ({ children }: { children: ReactNode }) => (
  <Text numberOfLines={1} className="min-w-0 shrink text-[13px] text-muted-foreground leading-4">
    {children}
  </Text>
);

export interface TimelineLinkProps {
  label: string;
  text?: string;
  emoji?: string;
  role: "link" | "button";
  onPress: () => void;
}

export const TimelineLink = ({ label, text, emoji, role, onPress }: TimelineLinkProps) => (
  <Pressable
    accessibilityRole={role}
    accessibilityLabel={label}
    onPress={onPress}
    hitSlop={LINK_HIT_SLOP}
    className="min-w-0 shrink flex-row items-center gap-1 active:opacity-60"
  >
    {emoji === undefined ? null : (
      <EmojiText size={13} className="-my-[1.5px]">
        {emoji}
      </EmojiText>
    )}
    <Text numberOfLines={1} className="shrink text-[13px] text-muted-foreground leading-4">
      {text ?? label}
    </Text>
  </Pressable>
);

export interface TimelineActorProps {
  event: ConversationEvent;
  fullName?: boolean;
}

export const TimelineActor = ({ event, fullName = false }: TimelineActorProps) => {
  const router = useRouter();
  const myMemberId = useMyMemberId();
  const user = event.actorMember?.user;
  const fallback = user ? memberDisplayName(user) : m.circles_former_member_sentence_start();
  const shortName = user?.firstName || fallback;
  const name = event.actorMemberId === myMemberId ? m.common_labels_you() : shortName;
  const label = (
    <>
      {event.actorMemberId ? (
        <AvatarWrapper memberId={event.actorMemberId} className="mr-1.5 size-4" />
      ) : null}
      <Text
        numberOfLines={1}
        className="min-w-0 shrink text-[13px] text-muted-foreground leading-4"
      >
        {fullName && event.actorMemberId !== myMemberId ? fallback : name}
      </Text>
    </>
  );

  if (!event.actorMemberId || event.actorMemberId === myMemberId) {
    return <View className="min-w-0 shrink flex-row items-center">{label}</View>;
  }

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={name}
      onPress={() => router.push(`/person/${event.actorMemberId}`)}
      hitSlop={LINK_HIT_SLOP}
      className="min-w-0 shrink flex-row items-center active:opacity-60"
    >
      {label}
    </Pressable>
  );
};
