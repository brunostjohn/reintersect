import type { VideoCue } from "@/components/video/types";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Text } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { ChevronRight } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { captureMobileEvent } from "@/lib/analytics";
import { TrayTranscriptPanel } from "./TrayTranscriptPanel";
import { useTrayTranscript } from "./useTrayTranscript";

const CHEVRON_SIZE = 14;

export interface TrayVideoTranscriptProps {
  fileUploadId: string;
  durationMs: number | null;
  currentTimeMs: number;
  onSeek: (timeMs: number) => void;
  onQuote?: (cue: VideoCue) => void;
  onReply?: (cue: VideoCue) => void;
}

export const TrayVideoTranscript = ({
  fileUploadId,
  durationMs,
  currentTimeMs,
  onSeek,
  onQuote,
  onReply,
}: TrayVideoTranscriptProps) => {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const reported = useRef(false);
  const transcript = useTrayTranscript({ fileUploadId, enabled: opened });
  const activeSeq = Option.getOrNull(
    Option.map(
      Array.findLast(transcript.cues, (cue) => cue.startMs <= currentTimeMs),
      (cue) => cue.seq,
    ),
  );
  const label =
    durationMs === null
      ? m.video_transcript_label()
      : m.video_transcript_label_with_duration({ time: formatVideoTimestamp(durationMs) });
  const cueCount = transcript.cues.length;

  useEffect(() => {
    if (!(opened && transcript.loaded) || reported.current) return;

    reported.current = true;
    captureMobileEvent("video_transcript_opened", {
      file_upload_id: fileUploadId,
      video_surface: "reply",
      cue_count: cueCount,
    });
  }, [opened, transcript.loaded, fileUploadId, cueCount]);

  return (
    <View className="w-full">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={guardMenuPress(() => {
          setOpen((value) => !value);
          setOpened(true);
        })}
        className="-ml-2 h-11 flex-row items-center gap-1 self-start rounded-md px-2 active:opacity-60"
      >
        <View style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}>
          <Icon icon={ChevronRight} size={CHEVRON_SIZE} />
        </View>
        <Text className="text-[13px] text-muted-foreground tabular-nums">{label}</Text>
      </Pressable>
      {open ? (
        <View className="pt-1">
          <TrayTranscriptPanel
            state={transcript.state}
            cues={transcript.cues}
            activeSeq={activeSeq}
            onSeek={onSeek}
            onRetry={transcript.retry}
            onQuote={onQuote}
            onReply={onReply}
          />
        </View>
      ) : null}
    </View>
  );
};
