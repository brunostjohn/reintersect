import type { CircleCardAction, CircleCardCircle, CircleMember, CircleMemberCount } from "./types";
import { m } from "@reintersect/copy/messages";
import { EmojiText, Skeleton, Text } from "@reintersect/ui-react-native";
import { Globe, LockKeyhole, LogIn, MessagesSquare } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { FaceStack } from "@/components/chat/rows/FaceStack";
import { Icon } from "@/components/native/Icon";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { CircleBannerStrip } from "./CircleBannerStrip";

const EMOJI_BOX = 36;

const memberCountText = ({ count, capped }: CircleMemberCount) =>
  capped ? m.circle_about_members_capped({ count }) : m.circle_about_members({ count });

interface CircleIdentityProps {
  circle: CircleCardCircle;
  onOpen: () => void;
}

const CircleIdentity = ({ circle, onOpen }: CircleIdentityProps) => {
  const isPrivate = circle.visibility === "private";

  return (
    <View className="min-w-0 flex-row items-center gap-2.5">
      <View className="size-9 shrink-0 items-center justify-center" importantForAccessibility="no">
        <EmojiText size={28} style={{ lineHeight: EMOJI_BOX }}>
          {circle.emoji}
        </EmojiText>
      </View>
      <View className="min-w-0 flex-1">
        <Pressable accessibilityRole="link" onPress={onOpen} className="active:opacity-60">
          <Text className="font-semibold text-[15px] text-foreground leading-5" numberOfLines={2}>
            {circle.name}
          </Text>
        </Pressable>
        <View className="mt-0.5 h-4 flex-row items-center gap-1">
          <Icon icon={isPrivate ? LockKeyhole : Globe} size={12} />
          <Text className="text-muted-foreground text-xs leading-4">
            {isPrivate ? m.circles_visibility_private() : m.circles_visibility_public()}
          </Text>
        </View>
      </View>
    </View>
  );
};

interface CircleCardCtaProps {
  action: CircleCardAction | undefined;
  joinPending: boolean;
  onJoin: () => void;
  onOpen: () => void;
}

const CircleCardCta = ({ action, joinPending, onJoin, onOpen }: CircleCardCtaProps) => {
  if (action === undefined) return <Skeleton className="h-8 w-full rounded-md" />;

  const join = action === "join";

  return (
    <SettingsButton
      testID={join ? "circleCardJoin" : "circleCardOpen"}
      label={join ? m.circle_about_join() : m.common_actions_open()}
      icon={join ? LogIn : MessagesSquare}
      variant="default"
      size="sm"
      className="w-full"
      disabled={join && joinPending}
      onPress={join ? onJoin : onOpen}
    />
  );
};

export interface CircleCardProps extends CircleCardCtaProps {
  circle: CircleCardCircle;
  faces: ReadonlyArray<CircleMember>;
  memberCount: CircleMemberCount | undefined;
}

export const CircleCard = ({
  circle,
  faces,
  memberCount,
  action,
  joinPending,
  onJoin,
  onOpen,
}: CircleCardProps) => (
  <View>
    <CircleBannerStrip
      slug={circle.slug}
      image={circle.image}
      imageTransformedAt={circle.imageTransformedAt}
    />
    <View className="gap-3 px-4 pt-3 pb-4">
      <CircleIdentity circle={circle} onOpen={onOpen} />
      {circle.description ? (
        <Text className="text-[13px] text-muted-foreground leading-5" numberOfLines={3}>
          {circle.description}
        </Text>
      ) : null}
      <View className="h-5 min-w-0 flex-row items-center justify-between gap-2">
        {memberCount ? (
          <Text
            className="min-w-0 shrink text-muted-foreground text-xs tabular-nums"
            numberOfLines={1}
          >
            {memberCountText(memberCount)}
          </Text>
        ) : (
          <Skeleton className="h-3 w-16" />
        )}
        {faces.length > 0 ? (
          <FaceStack
            faces={faces}
            keyOf={(face) => face.id}
            size="sm"
            renderFace={(face) => <AvatarWrapper memberId={face.memberId} className="size-full" />}
          />
        ) : null}
      </View>
      <CircleCardCta action={action} joinPending={joinPending} onJoin={onJoin} onOpen={onOpen} />
    </View>
  </View>
);
