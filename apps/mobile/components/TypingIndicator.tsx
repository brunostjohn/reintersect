import type { TypingScope } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import {
  PRESENCE_FAST_MS,
  presenceFadeIn,
  presenceFadeOut,
} from "@/components/native/presenceMotion";
import { useTypingWatch } from "@/hooks/useRealtimeActivity";

const MAX_TYPING_AVATARS = 3;
const TYPING_LINE_STYLE = { height: 20 };

export interface TypingIndicatorProps {
  scope: TypingScope | null | undefined;
  className?: string;
  reserved?: boolean;
}

export const TypingIndicator = ({ scope, className, reserved = false }: TypingIndicatorProps) => {
  const reduceMotion = useReducedMotion();
  const typers = useTypingWatch(scope);
  const [members, membersDetails] = useQuery(
    typers.length > 0 && queries.people.typersMembers({ typers }),
  );
  const firstTyper = (members ?? []).find((member) => member.id === typers[0]);
  const named = typers.length > 1 || firstTyper !== undefined || membersDetails.type === "complete";
  const visible = typers.length > 0 && named;
  const text =
    typers.length > 1
      ? m.mobile_typing_multiple({ count: typers.length })
      : m.mobile_typing_one({ name: firstTyper?.user?.firstName ?? m.mobile_typing_someone() });

  const line = (
    <View className="flex-row items-center gap-2">
      <View className="flex-row items-center">
        {typers.slice(0, MAX_TYPING_AVATARS).map((memberId, index) => (
          <View key={memberId} className={index > 0 ? "-ml-1.5" : undefined}>
            <AvatarWrapper memberId={memberId} className="size-4" />
          </View>
        ))}
      </View>
      <Text className="text-footnote text-muted-foreground">{text}</Text>
    </View>
  );

  if (!reserved) {
    return visible ? (
      <View className={className} testID="typingIndicator">
        {line}
      </View>
    ) : null;
  }

  return (
    <View
      pointerEvents="none"
      className={cn("justify-center", className)}
      style={TYPING_LINE_STYLE}
    >
      {visible ? (
        <Animated.View
          testID="typingIndicator"
          entering={presenceFadeIn(reduceMotion, PRESENCE_FAST_MS)}
          exiting={presenceFadeOut(reduceMotion)}
        >
          {line}
        </Animated.View>
      ) : null}
    </View>
  );
};
