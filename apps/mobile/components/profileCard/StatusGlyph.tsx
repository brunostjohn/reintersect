import { useQuery } from "@reintersect/database/zero/react";
import { ReactionKeyFromString } from "@reintersect/effect/schema/reactionKey";
import { EmojiText, RemoteImage, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Option, Schema } from "effect";
import { EMOJI_RUNG, entityImageUri } from "@/lib/apolloCdn";

const DELETED_EMOJI_OPACITY = 0.5;
const GLYPH_LINE_HEIGHT = 1.2;

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

export interface StatusGlyphProps {
  emoji: string;
  size: number;
}

interface CustomStatusGlyphProps {
  customEmojiId: string;
  size: number;
}

const CustomStatusGlyph = ({ customEmojiId, size }: CustomStatusGlyphProps) => {
  const [customEmoji] = useQuery(queries.customEmoji.workspace({}));
  const record = customEmoji.find((emoji) => emoji.id === customEmojiId);

  if (!record) return <Text className="font-[Menlo] text-muted-foreground text-xs">:?:</Text>;

  const uri = entityImageUri({
    image: record.image,
    imageTransformedAt: record.imageTransformedAt,
    context: "emoji",
    width: EMOJI_RUNG,
  });

  return (
    <RemoteImage
      source={{ uri }}
      recyclingKey={uri}
      contentFit="contain"
      accessibilityLabel={`:${record.name}:`}
      style={{
        height: size,
        opacity: record.deletedAt === null ? 1 : DELETED_EMOJI_OPACITY,
        width: size,
      }}
    />
  );
};

export const StatusGlyph = ({ emoji, size }: StatusGlyphProps) => {
  const key = decodeReactionKey(emoji);

  if (Option.isSome(key) && key.value._tag === "custom") {
    return <CustomStatusGlyph customEmojiId={key.value.customEmojiId} size={size} />;
  }

  return (
    <EmojiText size={size} style={{ lineHeight: Math.ceil(size * GLYPH_LINE_HEIGHT) }}>
      {emoji}
    </EmojiText>
  );
};
