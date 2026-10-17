import type { TextReactionMarkerStack } from "#react-native/textReactions/markTextReactions.ts";
import type { TiptapContentSurface } from "./types";
import { m } from "@reintersect/copy/messages";
import { ReactionKeyFromString } from "@reintersect/effect/schema/reactionKey";
import { cn, EmojiText, RemoteImage, Text } from "@reintersect/ui-react-native";
import { Match, Option, Schema } from "effect";
import { Pressable, View } from "react-native";
import { LineStrut, useInlineBoxAlignment } from "./chip";
import { usePressGuard, useTiptapContentOptions } from "./context";

const BUBBLE_STYLE = {
  borderCurve: "continuous",
  shadowColor: "#000",
  shadowOffset: { width: 0, height: 1 },
  shadowOpacity: 0.06,
  shadowRadius: 1.5,
} as const;

const MARKER_SURFACES = {
  page: { edge: "border-border/70", fill: "bg-background dark:bg-muted" },
  thread: { edge: "border-card-foreground/15", fill: "bg-background" },
} as const satisfies Record<TiptapContentSurface, Record<"edge" | "fill", string>>;

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

const ThreadTint = ({ round }: { round: boolean }) => (
  <View
    pointerEvents="none"
    className={cn("absolute inset-0 bg-muted/50", round && "rounded-full")}
  />
);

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
  const guard = usePressGuard();
  const surface = useTiptapContentOptions().surface ?? "page";
  const tone = MARKER_SURFACES[surface];
  const thread = surface === "thread";

  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={m.text_reactions_marker_label({ count: marker.count })}
      onPress={onPress && guard(onPress)}
      disabled={!onPress}
      hitSlop={10}
      className="flex-row items-center pl-2 active:opacity-60"
      style={alignment.style}
    >
      <LineStrut onTextLayout={alignment.onStrutLayout} />
      <View
        className={cn(
          "h-[22px] flex-row items-center rounded-full border px-1.5",
          tone.edge,
          tone.fill,
        )}
        style={BUBBLE_STYLE}
      >
        {thread ? <ThreadTint round /> : null}
        <View
          className={cn(
            "absolute top-[6.5px] -left-[4.5px] size-2 rotate-45 border-b border-l",
            tone.edge,
            tone.fill,
          )}
        >
          {thread ? <ThreadTint round={false} /> : null}
        </View>
        {marker.emojis.map((emoji, index) => (
          <View
            key={emoji}
            className={cn(
              "size-[18px] items-center justify-center rounded-full",
              tone.fill,
              index > 0 && "-ml-[5px]",
            )}
          >
            {thread ? <ThreadTint round /> : null}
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
