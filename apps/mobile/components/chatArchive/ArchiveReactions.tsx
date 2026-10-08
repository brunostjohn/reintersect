import type { ArchiveReactionGlyph } from "./archiveReactionGlyphs";
import { m } from "@reintersect/copy/messages";
import { EmojiText, RemoteImage, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { useArchive } from "./archiveContext";
import { archiveReactionGlyph, archiveReactions } from "./archiveReactionGlyphs";

const CUSTOM_EMOJI_SIZE = 18;

const glyphLabel = (glyph: ArchiveReactionGlyph) =>
  glyph.kind === "text" ? glyph.text : `:${glyph.name}:`;

export interface ArchiveReactionsProps {
  reactions: unknown;
}

export const ArchiveReactions = ({ reactions }: ArchiveReactionsProps) => {
  const { customImages } = useArchive();
  const visible = archiveReactions(reactions);

  if (visible.length === 0) return null;

  return (
    <View className="mt-1.5 flex-row flex-wrap items-center gap-x-3 gap-y-1">
      {visible.map((reaction) => {
        const glyph = archiveReactionGlyph(reaction, customImages);

        return (
          <View
            key={reaction.name}
            accessible
            accessibilityLabel={m.composer_reaction_label({
              label: glyphLabel(glyph),
              countText: m.composer_reaction_count({ count: reaction.count }),
            })}
            className="min-h-6 flex-row items-center gap-1"
          >
            {glyph.kind === "image" ? (
              <RemoteImage
                source={{ uri: glyph.uri }}
                recyclingKey={glyph.uri}
                contentFit="contain"
                style={{ height: CUSTOM_EMOJI_SIZE, width: CUSTOM_EMOJI_SIZE }}
              />
            ) : (
              <EmojiText size={16}>{glyph.text}</EmojiText>
            )}
            <Text className="font-semibold text-footnote text-muted-foreground tabular-nums">
              {reaction.count}
            </Text>
          </View>
        );
      })}
    </View>
  );
};
