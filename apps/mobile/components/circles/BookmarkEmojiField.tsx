import type { BookmarkCustomEmoji } from "@/components/circles/bookmarkTypes";
import { m } from "@reintersect/copy/messages";
import { cn, RemoteImage, Text } from "@reintersect/ui-react-native";
import { SmilePlus } from "lucide-react-native";
import { Pressable, ScrollView, View } from "react-native";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { FormField } from "@/components/native/FormField";
import { Icon } from "@/components/native/Icon";
import { entityImageUri, LARGE_EMOJI_RUNG } from "@/lib/apolloCdn";

const EMOJI_SIZE = { height: 22, width: 22 };

const CustomEmojiImage = ({ emoji }: { emoji: BookmarkCustomEmoji }) => {
  const uri = entityImageUri({
    image: emoji.image,
    imageTransformedAt: emoji.imageTransformedAt,
    context: "emoji",
    width: LARGE_EMOJI_RUNG,
  });

  return (
    <RemoteImage source={{ uri }} recyclingKey={uri} contentFit="contain" style={EMOJI_SIZE} />
  );
};

interface EmojiGlyphProps {
  emoji: string | null;
  custom: BookmarkCustomEmoji | undefined;
}

const EmojiGlyph = ({ emoji, custom }: EmojiGlyphProps) => {
  if (custom) return <CustomEmojiImage emoji={custom} />;
  if (emoji && !emoji.startsWith("custom:")) {
    return <Text className="text-[22px] leading-7">{emoji}</Text>;
  }
  return <Icon icon={SmilePlus} size={18} tone="secondary" />;
};

export interface BookmarkEmojiFieldProps {
  emoji: string | null;
  customEmoji: ReadonlyArray<BookmarkCustomEmoji>;
  helper: string | undefined;
  disabled: boolean;
  onChange: (emoji: string | null) => void;
}

export const BookmarkEmojiField = ({
  emoji,
  customEmoji,
  helper,
  disabled,
  onChange,
}: BookmarkEmojiFieldProps) => {
  const { pickEmoji } = useEmojiPicker();
  const selectedCustom = emoji?.startsWith("custom:")
    ? customEmoji.find((item) => item.id === emoji.slice(7))
    : undefined;

  return (
    <FormField
      label={`${m.common_labels_emoji()} ${m.circles_bookmarks_optional()}`}
      helper={helper}
    >
      <View className="flex-row items-center gap-2">
        <Pressable
          testID="circleBookmarkEmojiField"
          accessibilityRole="button"
          accessibilityLabel={m.circles_bookmarks_choose_emoji_label()}
          disabled={disabled}
          onPress={() => pickEmoji((native) => onChange(native))}
          className="size-11 items-center justify-center rounded-md border border-input active:bg-muted"
          style={{ borderCurve: "continuous" }}
        >
          <EmojiGlyph emoji={emoji} custom={selectedCustom} />
        </Pressable>
        {customEmoji.length > 0 ? (
          <ScrollView
            horizontal
            className="flex-1"
            contentContainerClassName="gap-2"
            showsHorizontalScrollIndicator={false}
          >
            {customEmoji.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={item.name}
                accessibilityState={{ selected: emoji === `custom:${item.id}` }}
                disabled={disabled}
                onPress={() => onChange(`custom:${item.id}`)}
                className={cn(
                  "size-11 items-center justify-center rounded-md border",
                  emoji === `custom:${item.id}` ? "border-foreground/20 bg-muted" : "border-input",
                )}
                style={{ borderCurve: "continuous" }}
              >
                <CustomEmojiImage emoji={item} />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {emoji ? (
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            onPress={() => onChange(null)}
            hitSlop={8}
            className="min-h-11 justify-center px-2 active:opacity-60"
          >
            <Text className="text-footnote text-muted-foreground">{m.common_actions_clear()}</Text>
          </Pressable>
        ) : null}
      </View>
    </FormField>
  );
};
