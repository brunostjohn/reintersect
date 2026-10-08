import type { BookmarkCustomEmoji, BookmarkRow } from "@/components/circles/bookmarkTypes";
import { EmojiText, RemoteImage, Text } from "@reintersect/ui-react-native";
import { ChevronDown, Folder, Link } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { EMOJI_RUNG, entityImageUri } from "@/lib/apolloCdn";

export const BOOKMARK_CHIP_HEIGHT = 34;

interface BookmarkGlyphProps {
  row: BookmarkRow;
  customEmoji: ReadonlyArray<BookmarkCustomEmoji>;
}

const BookmarkGlyph = ({ row, customEmoji }: BookmarkGlyphProps) => {
  const customId = row.emoji?.startsWith("custom:") ? row.emoji.slice(7) : null;
  const custom = customEmoji.find((item) => item.id === customId && item.deletedAt === null);

  if (custom) {
    const uri = entityImageUri({
      image: custom.image,
      imageTransformedAt: custom.imageTransformedAt,
      context: "emoji",
      width: EMOJI_RUNG,
    });

    return (
      <RemoteImage
        source={{ uri }}
        recyclingKey={uri}
        contentFit="contain"
        style={{ height: 17, width: 17 }}
      />
    );
  }
  if (row.emoji && customId === null) {
    return <EmojiText size={15}>{row.emoji}</EmojiText>;
  }
  return <Icon icon={row.kind === "folder" ? Folder : Link} size={14} tone="secondary" />;
};

export interface BookmarkChipBodyProps extends BookmarkGlyphProps {
  folder?: boolean;
  accessibilityLabel?: string;
}

export const BookmarkChipBody = ({
  row,
  customEmoji,
  folder = false,
  accessibilityLabel,
}: BookmarkChipBodyProps) => (
  <View
    accessible={accessibilityLabel !== undefined}
    accessibilityRole={accessibilityLabel === undefined ? undefined : "button"}
    accessibilityLabel={accessibilityLabel}
    className="flex-row items-center gap-1.5 rounded-full border border-border px-3"
    style={{ borderCurve: "continuous", height: BOOKMARK_CHIP_HEIGHT }}
  >
    <BookmarkGlyph row={row} customEmoji={customEmoji} />
    <Text className="max-w-40 text-subhead" numberOfLines={1}>
      {row.name}
    </Text>
    {folder ? <Icon icon={ChevronDown} size={12} tone="secondary" /> : null}
  </View>
);
