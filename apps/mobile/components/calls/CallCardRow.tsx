import type { ReactNode } from "react";
import type { CallPerson, CallRecord, VisibleCallCardState } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Text } from "@reintersect/ui-react-native";
import { Duration } from "effect";
import { CalendarPlus, Phone } from "lucide-react-native";
import { View } from "react-native";
import { CallFaces } from "@/components/calls/CallFaces";
import { liveTopic } from "@/components/calls/callCardState";
import {
  DEFAULT_CALL_DURATION_MINUTES,
  formatDurationMinutes,
  formatScheduledFor,
  formatStartsIn,
} from "@/components/calls/callFormat";
import { useNow } from "@/components/calls/useNow";
import { Icon } from "@/components/native/Icon";

const LIVE_TICK_MS = Duration.toMillis(Duration.seconds(1));

const TOPIC_STYLE = { flexShrink: 3 };

export const isUpcomingState = (state: VisibleCallCardState) =>
  state === "scheduled" || state === "scheduled_joinable";

export const isLiveState = (state: VisibleCallCardState) =>
  state === "live" || state === "live_empty";

export const CallGlyph = ({ state }: { state: VisibleCallCardState }) => (
  <View className="size-7 shrink-0 items-center justify-center rounded-full bg-muted/50">
    <Icon icon={isUpcomingState(state) ? CalendarPlus : Phone} size={14} tone="secondary" />
  </View>
);

const LiveDot = () => <View className="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300" />;

export type CallRowSource = Pick<
  CallRecord,
  "startedAt" | "scheduledFor" | "durationMinutes" | "presentCount" | "processingStatus"
> &
  Partial<Pick<CallRecord, "note" | "liveHeadline" | "liveHeadlineAt">>;

interface CallStateProps {
  call: CallRowSource;
  state: VisibleCallCardState;
}

const LiveStatus = ({ call, state }: CallStateProps) => {
  const nowMs = useNow(LIVE_TICK_MS);
  const elapsed = call.startedAt === null ? "" : formatVideoTimestamp(nowMs - call.startedAt);
  const topic =
    state === "live"
      ? liveTopic({
          headline: call.liveHeadline ?? null,
          headlineAt: call.liveHeadlineAt ?? null,
          nowMs,
        })
      : null;
  const status =
    state === "live" && elapsed !== ""
      ? `${m.calls_recap_card_live()} · ${elapsed}`
      : m.calls_recap_card_live();

  return (
    <>
      <View accessibilityRole="text" className="shrink-0 flex-row items-center gap-1.5">
        <LiveDot />
        <Text className="text-[13px] text-muted-foreground leading-5 tabular-nums">{status}</Text>
      </View>
      {topic ? (
        <Text
          numberOfLines={1}
          className="min-w-0 text-[13px] text-muted-foreground leading-5"
          style={TOPIC_STYLE}
        >
          {`· ${topic}`}
        </Text>
      ) : null}
    </>
  );
};

export interface CallCardRowProps extends CallStateProps {
  title: string;
  nowMs: number;
  facts: string;
  present: readonly CallPerson[];
  recapDeleted: string | undefined;
  notice?: string;
  qualifier?: ReactNode;
  wide: boolean;
  trailing: ReactNode;
  footnote?: ReactNode;
}

const metaText = ({ call, state, nowMs, facts }: CallCardRowProps) => {
  if (!isUpcomingState(state)) return facts;
  if (call.scheduledFor === null) return "";
  if (state === "scheduled_joinable") return formatStartsIn(call.scheduledFor, nowMs);

  return `${formatScheduledFor(call.scheduledFor, nowMs)} · ${formatDurationMinutes(call.durationMinutes ?? DEFAULT_CALL_DURATION_MINUTES)}`;
};

const sublineText = ({ call, state, recapDeleted, notice, wide }: CallCardRowProps) => {
  if (notice !== undefined) return notice;
  if (isUpcomingState(state)) return wide ? (call.note?.trim() ?? "") : "";
  if (state === "live_empty") return m.calls_recap_card_nobody_in_call();
  if (state === "ended_working") {
    return call.processingStatus === "summarizing"
      ? m.calls_recap_writing_summary()
      : m.calls_recap_card_transcribing();
  }
  if (state === "ended_no_transcript") return m.calls_recap_card_no_transcript();
  if (state === "ended_failed") return m.calls_recap_card_summary_failed();

  return recapDeleted ?? "";
};

const MetaText = ({ text }: { text: string }) => (
  <Text
    numberOfLines={1}
    className="min-w-0 text-[13px] text-muted-foreground leading-5 tabular-nums"
    style={TOPIC_STYLE}
  >
    {text}
  </Text>
);

export const CallCardRow = (props: CallCardRowProps) => {
  const { call, title, state, wide, present, qualifier, trailing, footnote } = props;
  const meta = metaText(props);
  const subline = sublineText(props);
  const metaOwnLine = !(wide || isLiveState(state));

  return (
    <View className="min-w-0 flex-row items-center gap-2">
      <CallGlyph state={state} />
      <View className="min-w-0 flex-1">
        <View className="min-w-0 flex-row items-center gap-x-1.5">
          <Text numberOfLines={1} className="min-w-0 shrink font-medium text-[13px] leading-5">
            {title}
          </Text>
          {qualifier}
          {isLiveState(state) ? <LiveStatus call={call} state={state} /> : null}
          {!isLiveState(state) && meta !== "" && !metaOwnLine ? (
            <MetaText text={`· ${meta}`} />
          ) : null}
        </View>
        {metaOwnLine && meta !== "" ? <MetaText text={meta} /> : null}
        {subline === "" ? null : (
          <Text numberOfLines={1} className="text-muted-foreground text-xs leading-4">
            {subline}
          </Text>
        )}
        {footnote}
      </View>
      {wide && state === "live" ? (
        <View className="shrink-0 flex-row items-center gap-2">
          <CallFaces people={present} ring="card" />
          <Text numberOfLines={1} className="text-[13px] text-muted-foreground leading-5">
            {m.calls_recap_card_present_count({ count: call.presentCount })}
          </Text>
        </View>
      ) : null}
      {trailing}
    </View>
  );
};
