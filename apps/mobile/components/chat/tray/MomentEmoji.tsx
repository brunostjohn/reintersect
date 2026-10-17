import { ReactionKeyFromString } from "@reintersect/effect/schema/reactionKey";
import { useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { EmojiText, RemoteImage } from "@reintersect/ui-react-native";
import { Option, Schema } from "effect";

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

const UNAVAILABLE_EMOJI = ":?:";

export interface MomentEmojiProps {
  emoji: string;
  size: number;
}

export const MomentEmoji = ({ emoji, size }: MomentEmojiProps) => {
  const { resolveCustomEmoji } = useTiptapContentOptions();
  const key = decodeReactionKey(emoji);
  const customUri = Option.flatMap(key, (decoded) =>
    decoded._tag === "custom"
      ? Option.fromNullable(resolveCustomEmoji?.(decoded.customEmojiId))
      : Option.none(),
  );

  if (Option.isSome(customUri)) {
    return (
      <RemoteImage
        source={{ uri: customUri.value }}
        recyclingKey={customUri.value}
        contentFit="contain"
        style={{ height: size, width: size }}
      />
    );
  }

  return (
    <EmojiText size={size} accessible={false}>
      {Option.match(key, {
        onNone: () => emoji,
        onSome: (decoded) => (decoded._tag === "unicode" ? decoded.emoji : UNAVAILABLE_EMOJI),
      })}
    </EmojiText>
  );
};
