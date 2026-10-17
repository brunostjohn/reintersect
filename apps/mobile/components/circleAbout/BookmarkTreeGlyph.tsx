import type { BookmarkCustomEmoji, BookmarkRow } from "@/components/circles/bookmarkTypes";
import { EmojiText, RemoteImage } from "@reintersect/ui-react-native";
import { Folder, FolderOpen, Link } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { EMOJI_RUNG, entityImageUri } from "@/lib/apolloCdn";

const GLYPH_BOX = 24;
const IMAGE_SIZE = 16;

export interface BookmarkTreeGlyphProps {
  row: BookmarkRow;
  customEmoji: ReadonlyArray<BookmarkCustomEmoji>;
  favicon: string | null;
  expanded: boolean;
}

const GlyphContent = ({ row, customEmoji, favicon, expanded }: BookmarkTreeGlyphProps) => {
  const headers = useAuthHeaders();
  const [failedFavicon, setFailedFavicon] = useState<string | null>(null);
  const customId = row.emoji?.startsWith("custom:") ? row.emoji.slice(7) : null;
  const custom = customEmoji.find((item) => item.id === customId && item.deletedAt === null);

  if (row.emoji && customId === null) return <EmojiText size={16}>{row.emoji}</EmojiText>;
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
        style={{ height: IMAGE_SIZE, width: IMAGE_SIZE }}
      />
    );
  }
  if (row.kind === "folder") {
    return <Icon icon={expanded ? FolderOpen : Folder} size={IMAGE_SIZE} tone="secondary" />;
  }
  if (favicon !== null && favicon !== failedFavicon) {
    return (
      <RemoteImage
        source={{ uri: favicon, headers }}
        recyclingKey={favicon}
        contentFit="contain"
        style={{ borderRadius: 3, height: IMAGE_SIZE, width: IMAGE_SIZE }}
        onError={() => setFailedFavicon(favicon)}
      />
    );
  }

  return <Icon icon={Link} size={IMAGE_SIZE} tone="secondary" />;
};

export const BookmarkTreeGlyph = (props: BookmarkTreeGlyphProps) => (
  <View
    importantForAccessibility="no"
    className="shrink-0 items-center justify-center"
    style={{ height: GLYPH_BOX, width: GLYPH_BOX }}
  >
    <GlyphContent {...props} />
  </View>
);
