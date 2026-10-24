import type { ConversationCard } from "@/components/chat/model/cardTypes";
import { BODY_EMOJI_LINE_HEIGHT, EmojiText, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { showsStatus } from "@/components/chat/rows/statusChipLabel";
import { phaseToneColor, statusIconOf } from "@/components/chat/rows/statusVisuals";
import { Icon } from "@/components/native/Icon";
import { WordFitText } from "@/components/WordFitText";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { PaneTitle } from "./PaneTitle";

const CIRCLE_EMOJI_SIZE = 17;
const CIRCLE_EMOJI_STYLE = { lineHeight: BODY_EMOJI_LINE_HEIGHT };
const DETAIL_EMOJI_SIZE = 10;
const STATUS_GLYPH_SIZE = 13;

interface PanePillPressProps {
  readonly maxWidth: number;
  readonly accessibilityHint: string;
  readonly onPress: () => void;
}

export interface PaneCirclePillProps extends PanePillPressProps {
  readonly emoji: string;
  readonly name: string;
}

export const PaneCirclePill = ({
  emoji,
  name,
  maxWidth,
  accessibilityHint,
  onPress,
}: PaneCirclePillProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={name}
    accessibilityHint={accessibilityHint}
    onPress={onPress}
    className="h-9 flex-row items-center gap-2 px-2 active:opacity-70"
    style={{ maxWidth }}
    testID="paneCircleTitle"
  >
    {emoji === "" ? null : (
      <EmojiText size={CIRCLE_EMOJI_SIZE} style={CIRCLE_EMOJI_STYLE}>
        {emoji}
      </EmojiText>
    )}
    <WordFitText
      text={name}
      numberOfLines={1}
      hug
      fitKey={`pane-circle:${maxWidth}:${emoji === ""}`}
      containerClassName="min-w-0 shrink"
      className="font-semibold text-body"
    />
  </Pressable>
);

export interface PaneConversationPillProps extends PanePillPressProps {
  readonly card: Pick<ConversationCard, "title" | "titleSource" | "status">;
  readonly circleEmoji: string;
  readonly circleName: string;
}

export const PaneConversationPill = ({
  card,
  circleEmoji,
  circleName,
  maxWidth,
  accessibilityHint,
  onPress,
}: PaneConversationPillProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const { status } = card;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={card.title}
      accessibilityValue={{ text: circleName }}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      className="h-9 min-w-0 justify-center px-2.5 active:opacity-70"
      style={{ maxWidth }}
      testID="paneConversationPill"
    >
      <View className="min-w-0 flex-row items-center gap-1.5">
        <View className="w-3.5 items-center">
          {showsStatus(status) ? (
            <Icon
              icon={statusIconOf(status)}
              size={STATUS_GLYPH_SIZE}
              color={phaseToneColor({
                phase: status.phase,
                scheme,
                mutedForeground: theme.mutedForeground,
              })}
            />
          ) : null}
        </View>
        <PaneTitle
          card={card}
          lines={1}
          className="shrink font-semibold text-[15px] leading-[18px]"
        />
      </View>
      <View className="min-w-0 flex-row items-center gap-1.5">
        <View className="w-3.5 items-center">
          {circleEmoji === "" ? null : (
            <EmojiText size={DETAIL_EMOJI_SIZE}>{circleEmoji}</EmojiText>
          )}
        </View>
        <Text
          numberOfLines={1}
          className="min-w-0 shrink text-[11px] text-muted-foreground leading-[14px]"
        >
          {circleName}
        </Text>
      </View>
    </Pressable>
  );
};
