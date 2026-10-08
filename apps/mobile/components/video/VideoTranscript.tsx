import type { TranscriptState, VideoCue } from "./types";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { Pressable, View } from "react-native";
import { ListSection } from "@/components/native/ListSection";

const STATE_MESSAGES: Record<Exclude<TranscriptState, "ready">, () => string> = {
  preparing: m.mobile_video_transcript_preparing,
  empty: m.mobile_video_no_transcript,
  failed: m.mobile_video_transcript_processing_failed,
  error: m.mobile_video_transcript_load_failed,
};

interface TranscriptStateOptions {
  isPending: boolean;
  isError: boolean;
  status: "None" | "Pending" | "Ready" | "Failed" | undefined;
  cueCount: number;
}

export const transcriptStateOf = ({
  isPending,
  isError,
  status,
  cueCount,
}: TranscriptStateOptions) => {
  if (isError) return "error";
  if (isPending || status === "Pending") return "preparing";
  if (status === "Failed") return "failed";
  if (status === "None" || cueCount === 0) return "empty";
  return "ready";
};

interface TranscriptRowProps {
  cue: VideoCue;
  active: boolean;
  onSeek: (timeMs: number) => void;
}

const TranscriptRow = ({ cue, active, onSeek }: TranscriptRowProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ selected: active }}
    onPress={() => onSeek(cue.startMs)}
    className="min-h-11 flex-row gap-3 px-4 py-2.5 active:bg-muted"
  >
    <Text
      className={cn(
        "w-14 pt-0.5 text-footnote tabular-nums",
        active ? "font-medium text-foreground" : "text-muted-foreground",
      )}
    >
      {formatVideoTimestamp(cue.startMs)}
    </Text>
    <Text className={cn("min-w-0 flex-1 text-body text-foreground", active && "font-medium")}>
      {cue.text}
    </Text>
  </Pressable>
);

export interface VideoTranscriptProps {
  cues: readonly VideoCue[];
  state: TranscriptState;
  currentTimeMs: number;
  onSeek: (timeMs: number) => void;
  onRetry: () => void;
}

export const VideoTranscript = ({
  cues,
  state,
  currentTimeMs,
  onSeek,
  onRetry,
}: VideoTranscriptProps) => {
  const activeSeq = Option.getOrNull(
    Option.map(
      Array.findLast(cues, (cue) => cue.startMs <= currentTimeMs),
      (cue) => cue.seq,
    ),
  );

  return (
    <ListSection title={m.mobile_video_transcript()} collapsible>
      {state === "ready" ? (
        cues.map((cue) => (
          <TranscriptRow key={cue.seq} cue={cue} active={cue.seq === activeSeq} onSeek={onSeek} />
        ))
      ) : (
        <View className="items-start gap-1 px-4 py-2">
          <Text
            accessibilityRole={state === "error" || state === "failed" ? "alert" : undefined}
            className="text-muted-foreground text-subhead"
          >
            {STATE_MESSAGES[state]()}
          </Text>
          {state === "error" || state === "failed" ? (
            <Pressable
              onPress={onRetry}
              accessibilityRole="button"
              hitSlop={8}
              className="min-h-11 justify-center active:opacity-50"
            >
              <Text className="font-medium text-body text-foreground">
                {m.common_actions_retry()}
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </ListSection>
  );
};
