/** @jsxImportSource react */
import type { EmojiColourMap } from "@reintersect/effect/emojiColours";
import type { ReactNode } from "react";
import type { PressableStateCallbackType } from "react-native";
import type { ReactionActor } from "@/components/reactions/reactionActors";
import { m } from "@reintersect/copy/messages";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { EmojiColourMapSchema } from "@reintersect/effect/emojiColours";
import { ReactionKeyFromString } from "@reintersect/effect/schema/reactionKey";
import { Text as ClassText, EmojiText, RemoteImage } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Option, Schema } from "effect";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { useMenuTouchClaim } from "@/components/menus/menuTouchClaim";
import { COUNT_STYLES, chipStyles as styles } from "@/components/reactions/reactionChipStyles";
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
  const touchClaim = useMenuTouchClaim();
  const { edgeColour, gradient, tintOpacity } = reactionChipColours({
    colourMap,
    isReacted,
    scheme,
  });
  const count = actors.length;
  const interactive = onPress !== undefined;
  const lift = scheme === "dark" ? styles.darkLift : styles.lightLift;
  const height = size === "compact" ? styles.compact : styles.regular;
  const frameStyle = ({ pressed }: PressableStateCallbackType) => [
    styles.frame,
    height,
    styles.chip,
    lift,
    pressed ? styles.pressed : null,
  ];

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
        guardMenuPress(() => {
          haptics.select();
          onPress();
        })
      }
      onPressIn={onLongPress && touchClaim.onPressIn}
      onPressOut={onLongPress && touchClaim.onPressOut}
      onLongPress={onLongPress}
      delayLongPress={LONG_PRESS_DELAY_MS}
      hitSlop={CHIP_HIT_SLOP}
      style={frameStyle}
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
      <Text lineBreakStrategyIOS="push-out" style={COUNT_STYLES[scheme][size]}>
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
          <ClassText className="text-muted-foreground text-xs">:?:</ClassText>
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
