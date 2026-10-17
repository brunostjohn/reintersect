import type { CircleCardCircle } from "@/components/circleCard/types";
import { m } from "@reintersect/copy/messages";
import { cn, EmojiText, Text } from "@reintersect/ui-react-native";
import { Globe, LockKeyhole, Plus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";

const EMOJI_BOX = 36;
const DESCRIPTION_LINES = 4;
const DESCRIPTION_CLASS = "text-[13px] text-foreground/80 leading-5";

interface AboutDescriptionProps {
  description: string;
}

const AboutDescription = ({ description }: AboutDescriptionProps) => {
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  return (
    <View className="items-start gap-0.5">
      <View className="self-stretch">
        <Text
          className={DESCRIPTION_CLASS}
          numberOfLines={expanded ? undefined : DESCRIPTION_LINES}
          testID="circleAboutDescription"
        >
          {description}
        </Text>
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          className={cn("absolute inset-x-0 top-0 opacity-0", DESCRIPTION_CLASS)}
          onTextLayout={(event) =>
            setOverflowing(event.nativeEvent.lines.length > DESCRIPTION_LINES)
          }
        >
          {description}
        </Text>
      </View>
      {overflowing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((current) => !current)}
          className="h-7 justify-center active:opacity-60"
        >
          <Text className="text-[13px] text-muted-foreground">
            {expanded ? m.circle_about_description_less() : m.circle_about_description_more()}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

export interface AboutIdentityProps {
  circle: CircleCardCircle;
  canManage: boolean;
  onAddDescription: () => void;
}

export const AboutIdentity = ({ circle, canManage, onAddDescription }: AboutIdentityProps) => {
  const isPrivate = circle.visibility === "private";

  return (
    <View className="gap-2" testID="circleAboutIdentity">
      <View className="min-w-0 flex-row items-center gap-2.5">
        <View
          className="size-9 shrink-0 items-center justify-center"
          importantForAccessibility="no"
        >
          <EmojiText size={28} style={{ lineHeight: EMOJI_BOX }}>
            {circle.emoji}
          </EmojiText>
        </View>
        <View className="min-w-0 flex-1">
          <Text
            accessibilityRole="header"
            className="font-semibold text-[15px] text-foreground leading-5"
          >
            {circle.name}
          </Text>
          <View className="mt-0.5 h-4 flex-row items-center gap-1">
            <Icon icon={isPrivate ? LockKeyhole : Globe} size={12} />
            <Text className="text-muted-foreground text-xs leading-4">
              {isPrivate ? m.circles_visibility_private() : m.circles_visibility_public()}
            </Text>
          </View>
        </View>
      </View>
      {circle.description ? <AboutDescription description={circle.description} /> : null}
      {!circle.description && canManage ? (
        <Pressable
          accessibilityRole="link"
          onPress={onAddDescription}
          className="h-7 flex-row items-center gap-1.5 self-start active:opacity-60"
          testID="circleAboutAddDescription"
        >
          <Icon icon={Plus} size={14} tone="secondary" />
          <Text className="text-[13px] text-muted-foreground">
            {m.circle_about_add_description()}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};
