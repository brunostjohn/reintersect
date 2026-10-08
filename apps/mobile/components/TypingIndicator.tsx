import type { TypingScope } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { useTypingWatch } from "@/hooks/useRealtimeActivity";

const MAX_TYPING_AVATARS = 3;

export interface TypingIndicatorProps {
  scope: TypingScope | null | undefined;
  className?: string;
}

export const TypingIndicator = ({ scope, className }: TypingIndicatorProps) => {
  const typers = useTypingWatch(scope);
  const [members] = useQuery(typers.length > 0 && queries.people.typersMembers({ typers }));

  if (typers.length === 0) return null;

  const firstTyper = (members ?? []).find((member) => member.id === typers[0]);
  const firstName = firstTyper?.user?.firstName;
  const text =
    typers.length > 1
      ? m.mobile_typing_multiple({ count: typers.length })
      : m.mobile_typing_one({ name: firstName ?? m.mobile_typing_someone() });

  return (
    <View className={cn("flex-row items-center gap-2", className)} testID="typingIndicator">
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
};
