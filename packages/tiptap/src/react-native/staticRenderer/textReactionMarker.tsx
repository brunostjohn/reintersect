import type { TextReactionMarkerStack } from "#react-native/textReactions/markTextReactions.ts";
import { m } from "@reintersect/copy/messages";
import { ReactionKeyFromString } from "@reintersect/effect/schema/reactionKey";
import { cn, EmojiText, RemoteImage, Text } from "@reintersect/ui-react-native";
import { Match, Option, Schema } from "effect";
import { Pressable, View } from "react-native";
import { LineStrut, useInlineBoxAlignment } from "./chip";
import { useTiptapContentOptions } from "./context";

const BUBBLE_STYLE = {
  borderCurve: "continuous",
  shadowColor: "#000",
  shadowOffset: { width: 0, height: 1 },
  shadowOpacity: 0.06,
  shadowRadius: 1.5,
} as const;

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

const MarkerGlyph = ({ emoji }: { emoji: string }) => {
  const { resolveCustomEmoji } = useTiptapContentOptions();
  const key = Option.getOrUndefined(decodeReactionKey(emoji));
  if (!key) return null;

  return Match.value(key).pipe(
    Match.tag("unicode", ({ emoji: glyph }) => <EmojiText size={13}>{glyph}</EmojiText>),
    Match.tag("custom", ({ customEmojiId }) => {
      const uri = resolveCustomEmoji?.(customEmojiId);

      return uri ? (
        <RemoteImage
          source={{ uri }}
          recyclingKey={uri}
          className="size-[13px]"
          contentFit="contain"
        />
      ) : (
        <Text className="font-mono text-[9px] text-muted-foreground leading-[12px]">:?:</Text>
      );
    }),
    Match.exhaustive,
  );
};

export interface TextReactionMarkerProps {
  marker: TextReactionMarkerStack;
  onPress?: () => void;
}

export const TextReactionMarker = ({ marker, onPress }: TextReactionMarkerProps) => {
  const alignment = useInlineBoxAlignment();

  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={m.text_reactions_marker_label({ count: marker.count })}
      onPress={onPress}
      disabled={!onPress}
      hitSlop={10}
      className="flex-row items-center pl-2 active:opacity-60"
      style={alignment.style}
    >
      <LineStrut onTextLayout={alignment.onStrutLayout} />
      <View
        className="h-[22px] flex-row items-center rounded-full border border-border/70 bg-background dark:bg-muted px-1.5"
        style={BUBBLE_STYLE}
      >
        <View className="absolute top-[6.5px] -left-[4.5px] size-2 rotate-45 border-border/70 border-b border-l bg-background dark:bg-muted" />
        {marker.emojis.map((emoji, index) => (
          <View
            key={emoji}
            className={cn(
              "size-[18px] items-center justify-center rounded-full bg-background dark:bg-muted",
              index > 0 && "-ml-[5px]",
            )}
          >
            <MarkerGlyph emoji={emoji} />
          </View>
        ))}
        {marker.overflow > 0 ? (
          <Text className="pr-0.5 pl-0.5 font-medium text-[11px] text-muted-foreground leading-[14px] tabular-nums">
            {`+${marker.overflow}`}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
};
