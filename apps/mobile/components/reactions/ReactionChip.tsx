import type { EmojiColourMap } from "@reintersect/effect/emojiColours";
import type { ReactNode } from "react";
import type { ReactionActor } from "@/components/reactions/reactionActors";
import { m } from "@reintersect/copy/messages";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { EmojiColourMapSchema } from "@reintersect/effect/emojiColours";
import { ReactionKeyFromString } from "@reintersect/effect/schema/reactionKey";
import { cn, EmojiText, RemoteImage, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Option, Schema } from "effect";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, View } from "react-native";
import { reactionChipColours } from "@/components/reactions/reactionColours";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { EMOJI_RUNG, entityImageUri } from "@/lib/apolloCdn";
import { useEmojiColourMap } from "@/lib/emoji/colourMaps";
import { haptics } from "@/lib/haptics";
import { hslWithAlpha } from "@/lib/theme";

export type ReactionChipSize = "regular" | "compact";

export interface ReactionChipProps {
  emoji: string;
  actors: ReactionActor[];
  isReacted: boolean;
  size?: ReactionChipSize;
  onPress?: () => void;
  onLongPress?: () => void;
}

interface ReactionChipFrameProps extends ReactionChipProps {
  label: string;
  glyph: ReactNode;
  colourMap: EmojiColourMap | undefined;
}

interface CustomReactionChipProps extends ReactionChipProps {
  customEmojiId: string;
}

const GRADIENT_START = { x: 0, y: 0 };

const GRADIENT_END = { x: 1, y: 1 };

const GLASS_START = { x: 0.5, y: 0 };

const GLASS_END = { x: 0.5, y: 1 };

const DELETED_EMOJI_OPACITY = 0.5;

const CHIP_HIT_SLOP = 8;

const LONG_PRESS_DELAY_MS = 350;

const styles = StyleSheet.create({
  chip: { borderCurve: "continuous", borderRadius: 999 },
  darkLift: { boxShadow: "0 1px 2px rgba(0, 0, 0, 0.28)" },
  edge: { borderCurve: "continuous", borderRadius: 999, borderWidth: 1.5 },
  layers: { borderCurve: "continuous", borderRadius: 999, overflow: "hidden" },
  lightLift: { boxShadow: "0 1px 2px rgba(9, 9, 11, 0.05)" },
});

const useGlassStops = () => {
  const scheme = useResolvedScheme();
  const theme = useTheme();

  return scheme === "dark"
    ? ([hslWithAlpha(theme.foreground, 0.09), hslWithAlpha(theme.foreground, 0.035)] as const)
    : ([hslWithAlpha(theme.background, 0.6), hslWithAlpha(theme.muted, 0.16)] as const);
};

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

const decodeColourMap = Schema.decodeUnknownOption(EmojiColourMapSchema);

const ReactionChipFrame = ({
  label,
  glyph,
  colourMap,
  actors,
  isReacted,
  size = "regular",
  onPress,
  onLongPress,
}: ReactionChipFrameProps) => {
  const scheme = useResolvedScheme();
  const glassStops = useGlassStops();
  const { edgeColour, gradient, tintOpacity } = reactionChipColours({
    colourMap,
    isReacted,
    scheme,
  });
  const count = actors.length;
  const interactive = onPress !== undefined;

  return (
    <Pressable
      accessibilityRole={interactive ? "button" : "text"}
      accessibilityLabel={m.mobile_reaction_accessibility({
        action: isReacted ? "remove" : "add",
        count,
        emoji: label,
      })}
      accessibilityHint={
        onLongPress ? m.mobile_reactions_reactionchip_long_press_to_see_who() : undefined
      }
      accessibilityState={{ selected: isReacted }}
      disabled={!interactive && onLongPress === undefined}
      onPress={
        onPress &&
        (() => {
          haptics.select();
          onPress();
        })
      }
      onLongPress={onLongPress}
      delayLongPress={LONG_PRESS_DELAY_MS}
      hitSlop={CHIP_HIT_SLOP}
      className={cn(
        "flex-row items-center gap-1.5 px-2.5 active:opacity-70",
        size === "compact" ? "h-6" : "h-7",
      )}
      style={[styles.chip, scheme === "dark" ? styles.darkLift : styles.lightLift]}
    >
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.layers]}>
        <LinearGradient
          colors={glassStops}
          start={GLASS_START}
          end={GLASS_END}
          style={StyleSheet.absoluteFill}
        />
        {gradient ? (
          <LinearGradient
            colors={gradient}
            start={GRADIENT_START}
            end={GRADIENT_END}
            style={[StyleSheet.absoluteFill, { opacity: tintOpacity }]}
          />
        ) : null}
      </View>
      {edgeColour ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.edge, { borderColor: edgeColour }]}
        />
      ) : null}
      {glyph}
      <Text
        className={cn(
          "font-medium text-foreground tabular-nums",
          size === "compact" ? "text-[11px] leading-[15px]" : "text-[12px] leading-4",
        )}
      >
        {count}
      </Text>
    </Pressable>
  );
};

const UnicodeReactionChip = (props: ReactionChipProps) => {
  const colourMap = useEmojiColourMap(props.emoji);

  return (
    <ReactionChipFrame
      {...props}
      label={props.emoji}
      colourMap={colourMap}
      glyph={<EmojiText size={props.size === "compact" ? 13 : 14}>{props.emoji}</EmojiText>}
    />
  );
};

const CustomReactionChip = ({ customEmojiId, ...props }: CustomReactionChipProps) => {
  const [customEmoji] = useZeroQuery(queries.customEmoji.workspace({}));
  const record = customEmoji.find((emoji) => emoji.id === customEmojiId);
  const glyphSize = props.size === "compact" ? 14 : 16;
  const uri = entityImageUri({
    image: record?.image,
    imageTransformedAt: record?.imageTransformedAt,
    context: "emoji",
    width: EMOJI_RUNG,
  });

  return (
    <ReactionChipFrame
      {...props}
      label={record ? `:${record.name}:` : m.composer_reaction_unavailable_custom_emoji()}
      colourMap={Option.getOrUndefined(decodeColourMap(record?.colourMap))}
      glyph={
        record ? (
          <RemoteImage
            source={{ uri }}
            recyclingKey={uri}
            contentFit="contain"
            style={{
              height: glyphSize,
              opacity: record.deletedAt === null ? 1 : DELETED_EMOJI_OPACITY,
              width: glyphSize,
            }}
          />
        ) : (
          <Text className="text-muted-foreground text-xs">:?:</Text>
        )
      }
    />
  );
};

export const ReactionChip = (props: ReactionChipProps) =>
  Option.match(decodeReactionKey(props.emoji), {
    onNone: () => <UnicodeReactionChip {...props} />,
    onSome: (key) =>
      key._tag === "custom" ? (
        <CustomReactionChip {...props} customEmojiId={key.customEmojiId} />
      ) : (
        <UnicodeReactionChip {...props} />
      ),
  });
