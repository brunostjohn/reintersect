import type { StatusCustomEmoji, StatusCustomEmojiLookup } from "./useStatusCustomEmoji";
import { m } from "@reintersect/copy/messages";
import { ReactionKeyFromString } from "@reintersect/effect/schema/reactionKey";
import { EmojiText, RemoteImage, Text } from "@reintersect/ui-react-native";
import { Option, Schema } from "effect";
import { View } from "react-native";
import { EMOJI_RUNG, entityImageUri } from "@/lib/apolloCdn";
import { usePresence } from "@/lib/presence/context";

const STATUS_EMOJI_SIZE = 14;
const DELETED_EMOJI_OPACITY = 0.5;

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

const CustomStatusImage = ({ record }: { record: StatusCustomEmoji | undefined }) => {
  if (record === undefined) {
    return <Text className="font-mono text-muted-foreground text-xs">:?:</Text>;
  }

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
      style={{
        height: STATUS_EMOJI_SIZE,
        opacity: record.deletedAt === null ? 1 : DELETED_EMOJI_OPACITY,
        width: STATUS_EMOJI_SIZE,
      }}
    />
  );
};

interface StatusGlyphOptions {
  readonly emoji: string;
  readonly customEmojiById: StatusCustomEmojiLookup;
}

const statusGlyph = ({ emoji, customEmojiById }: StatusGlyphOptions) => {
  const key = decodeReactionKey(emoji);

  if (Option.isNone(key) || key.value._tag !== "custom") {
    return <EmojiText size={STATUS_EMOJI_SIZE}>{emoji}</EmojiText>;
  }

  return <CustomStatusImage record={customEmojiById.get(key.value.customEmojiId)} />;
};

export interface PersonStatusEmojiProps {
  personId: string;
  customEmojiById: StatusCustomEmojiLookup;
}

export const PersonStatusEmoji = ({ personId, customEmojiById }: PersonStatusEmojiProps) => {
  const { status } = usePresence(personId);

  if (status === null) return null;

  return (
    <View
      accessible
      accessibilityLabel={m.member_status_sr_label({ status: status.text ?? status.emoji })}
      className="shrink-0"
    >
      {statusGlyph({ emoji: status.emoji, customEmojiById })}
    </View>
  );
};
