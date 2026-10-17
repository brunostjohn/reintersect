import type { GestureResponderEvent } from "react-native";
import type { MomentReactionSource } from "./useTrayMomentReactions";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { cn, EmojiText, Text } from "@reintersect/ui-react-native";
import { Plus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { GlassSurface } from "@/components/GlassButton";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const QUICK_MOMENT_EMOJIS: ReadonlyArray<string> = ["❤️", "👍", "😂"];

const BAR_RADIUS = 12;
const QUICK_EMOJI_SIZE = 20;
const ADD_ICON_SIZE = 20;

export interface MomentOrigin {
  readonly pageX: number;
  readonly pageY: number;
}

export interface TrayMomentBarProps {
  timeMs: number;
  activeEmojis: ReadonlySet<string>;
  disabled: boolean;
  onReact: (emoji: string, source: MomentReactionSource, origin?: MomentOrigin) => void;
  onReplyAt?: () => void;
}

export const TrayMomentBar = ({
  timeMs,
  activeEmojis,
  disabled,
  onReact,
  onReplyAt,
}: TrayMomentBarProps) => {
  const { pickEmoji } = useEmojiPicker();
  const time = formatVideoTimestamp(timeMs);

  return (
    <GlassSurface radius={BAR_RADIUS} className="flex-row items-center gap-1 p-1">
      <View
        accessibilityRole="toolbar"
        accessibilityLabel={m.video_pause_overlay_label({ time })}
        className="min-w-0 flex-1 flex-row items-center gap-1"
      >
        {onReplyAt === undefined ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.video_transcript_row_reply_at({ time })}
            onPress={guardMenuPress(() => {
              haptics.tap();
              onReplyAt();
            })}
            className="h-11 shrink-0 justify-center rounded-full bg-primary px-4 active:opacity-80"
          >
            <Text className="font-medium text-primary-foreground text-sm tabular-nums">
              {m.video_transcript_row_reply_at({ time })}
            </Text>
          </Pressable>
        )}
        {QUICK_MOMENT_EMOJIS.map((emoji) => (
          <Pressable
            key={emoji}
            accessibilityRole="button"
            accessibilityLabel={m.video_pause_overlay_react_with({ emoji })}
            accessibilityState={{ selected: activeEmojis.has(emoji), disabled }}
            disabled={disabled}
            onPress={guardMenuPress(({ nativeEvent }: GestureResponderEvent) =>
              onReact(emoji, "overlay_quick", {
                pageX: nativeEvent.pageX,
                pageY: nativeEvent.pageY,
              }),
            )}
            className={cn(
              "size-11 items-center justify-center rounded-full active:bg-muted/60",
              activeEmojis.has(emoji) && "bg-muted",
            )}
          >
            <EmojiText size={QUICK_EMOJI_SIZE}>{emoji}</EmojiText>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={m.common_actions_add_reaction()}
          disabled={disabled}
          onPress={guardMenuPress(() =>
            pickEmoji((emoji) => onReact(emoji, "overlay_picker"), { customEmoji: "reaction" }),
          )}
          className="size-11 items-center justify-center rounded-full active:bg-muted/60"
        >
          <Icon icon={Plus} size={ADD_ICON_SIZE} tone="label" />
        </Pressable>
      </View>
    </GlassSurface>
  );
};
