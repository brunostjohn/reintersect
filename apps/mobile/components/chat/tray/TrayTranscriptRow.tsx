import type { VideoCue } from "@/components/video/types";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { cn, Text } from "@reintersect/ui-react-native";
import { Ellipsis, Quote, Reply } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";

const ACTION_ICON_SIZE = 16;

interface RowActionProps {
  icon: typeof Quote;
  label: string;
  onPress: () => void;
}

const RowAction = ({ icon, label, onPress }: RowActionProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={guardMenuPress(onPress)}
    className="size-11 items-center justify-center rounded-md active:bg-muted/60"
  >
    <Icon icon={icon} size={ACTION_ICON_SIZE} />
  </Pressable>
);

export interface TrayTranscriptRowProps {
  cue: VideoCue;
  active: boolean;
  revealed: boolean;
  onSeek: (timeMs: number) => void;
  onReveal: (seq: number) => void;
  onQuote?: (cue: VideoCue) => void;
  onReply?: (cue: VideoCue) => void;
}

export const TrayTranscriptRow = ({
  cue,
  active,
  revealed,
  onSeek,
  onReveal,
  onQuote,
  onReply,
}: TrayTranscriptRowProps) => {
  const time = formatVideoTimestamp(cue.startMs);
  const hasActions = onQuote !== undefined || onReply !== undefined;

  return (
    <View className={cn("flex-row items-start rounded-md", active && "bg-muted/50")}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPress={guardMenuPress(() => onSeek(cue.startMs))}
        className="min-w-0 flex-1 flex-row items-baseline gap-3 rounded-md px-2 py-1.5"
      >
        <Text className="min-w-9 shrink-0 font-medium text-[11px] text-muted-foreground tabular-nums">
          {time}
        </Text>
        <Text className="min-w-0 flex-1 text-[13px] text-foreground leading-[18px]">
          {cue.text}
        </Text>
      </Pressable>
      {hasActions ? (
        <View className="shrink-0 flex-row items-center pr-1">
          {revealed ? null : (
            <RowAction
              icon={Ellipsis}
              label={m.video_transcript_row_show_actions({ time })}
              onPress={() => onReveal(cue.seq)}
            />
          )}
          {revealed && onQuote ? (
            <RowAction
              icon={Quote}
              label={m.video_transcript_row_quote()}
              onPress={() => onQuote(cue)}
            />
          ) : null}
          {revealed && onReply ? (
            <RowAction
              icon={Reply}
              label={m.video_transcript_row_reply_at({ time })}
              onPress={() => onReply(cue)}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
};
