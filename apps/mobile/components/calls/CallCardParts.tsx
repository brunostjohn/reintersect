import type { LayoutChangeEvent } from "react-native";
import type { CallPerson, VisibleCallCardState } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { AudioLines } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { isLiveState, isUpcomingState } from "@/components/calls/CallCardRow";
import { CallFaces } from "@/components/calls/CallFaces";
import { decodeCallSummary, summaryCountsLabel } from "@/components/calls/callSummary";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { WordFitText } from "@/components/WordFitText";
import { useTimestamp } from "@/hooks/useTimestamp";

const WIDE_CONTENT_WIDTH = 384;
const CARD_CHROME_WIDTH = 22;

export const CONTROL_HIT_SLOP = 8;

export const useWideCard = () => {
  const [wide, setWide] = useState(false);

  return {
    wide,
    onLayout: (event: LayoutChangeEvent) =>
      setWide(event.nativeEvent.layout.width - CARD_CHROME_WIDTH >= WIDE_CONTENT_WIDTH),
  };
};

export const isEndedState = (state: VisibleCallCardState) =>
  !(isUpcomingState(state) || isLiveState(state));

export interface EndedAtProps {
  endedAt: number;
}

export const EndedAt = ({ endedAt }: EndedAtProps) => {
  const time = useTimestamp(endedAt);

  return (
    <Text
      numberOfLines={1}
      className="shrink-0 text-muted-foreground text-xs leading-4 tabular-nums"
    >
      {m.mobile_calls_card_ended_at({ time })}
    </Text>
  );
};

export interface CallJoinButtonProps {
  pending: boolean;
  onJoin: () => void;
}

export const CallJoinButton = ({ pending, onJoin }: CallJoinButtonProps) => (
  <Pressable
    testID="callJoinButton"
    accessibilityRole="button"
    accessibilityState={{ disabled: pending }}
    disabled={pending}
    onPress={onJoin}
    hitSlop={CONTROL_HIT_SLOP}
    className={cn(
      "h-8 justify-center rounded-md border border-border bg-background px-3 active:bg-muted",
      pending && "opacity-50",
    )}
  >
    <Text className="font-medium text-sm">{m.calls_recap_join()}</Text>
  </Pressable>
);

export interface CallSummarySectionProps {
  summary: unknown;
  joined: readonly CallPerson[];
  degradedGapMinutes: number | null;
  onTranscript?: () => void;
}

export const CallSummarySection = ({
  summary: value,
  joined,
  degradedGapMinutes,
  onTranscript,
}: CallSummarySectionProps) => {
  const summary = decodeCallSummary(value);
  const counts = summary === null ? "" : summaryCountsLabel(summary);

  return (
    <>
      {summary === null ? null : (
        <View className="gap-1.5 pt-2.5">
          <View className="gap-1">
            <Text className="font-semibold text-sm">{summary.headline}</Text>
            <WordFitText
              text={summary.overview.text}
              numberOfLines={3}
              className="text-foreground/90 text-sm leading-[22px]"
            />
          </View>
          {counts === "" ? null : (
            <Text className="text-muted-foreground text-xs tabular-nums">{counts}</Text>
          )}
        </View>
      )}
      <View className="mt-2 min-w-0 flex-row items-center gap-3 border-border/70 border-t pt-2">
        <CallFaces people={joined} ring="card" />
        {degradedGapMinutes === null ? null : (
          <Text
            numberOfLines={1}
            className="min-w-0 shrink text-[11px] text-muted-foreground leading-4"
          >
            {m.calls_recap_card_untranscribed_minutes({ count: degradedGapMinutes })}
          </Text>
        )}
        {onTranscript ? (
          <Pressable
            accessibilityRole="link"
            onPress={guardMenuPress(onTranscript)}
            hitSlop={CONTROL_HIT_SLOP}
            className="ml-auto h-7 flex-row items-center gap-1.5 rounded-md px-2 active:bg-muted"
          >
            <Icon icon={AudioLines} size={14} tone="secondary" />
            <Text className="text-[13px] text-muted-foreground">
              {m.calls_recap_transcript_label()}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </>
  );
};
