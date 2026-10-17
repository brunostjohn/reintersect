import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Option } from "effect";
import {
  ArrowLeftRight,
  CircleCheck,
  Clock,
  GitPullRequestDraft,
  TriangleAlert,
} from "lucide-react-native";
import { useEffect } from "react";
import { View } from "react-native";
import { AgentErrorCardActions } from "@/components/agents/AgentErrorCardActions";
import { AgentSpinner } from "@/components/agents/AgentMessageParts";
import { Icon } from "@/components/native/Icon";
import { withoutOrphan } from "@/lib/agents/activityLabels";
import {
  agentErrorStatusLine,
  errorActions,
  formatResumeAt,
  isAgentNote,
  nextClockTick,
  resumeScheduled,
} from "@/lib/agents/agentErrorPresentation";
import { useRowOwnedState } from "@/lib/lists/listRowKey";

export interface AgentErrorCardProps {
  data: AgentErrorData;
  className?: string;
  accountReady?: boolean;
  onRetry?: () => Promise<void>;
  onResumeWhenAvailable?: () => Promise<void>;
}

interface QuietLineProps {
  icon: typeof CircleCheck;
  text: string;
  testID: string;
}

const QuietLine = ({ icon, text, testID }: QuietLineProps) => (
  <View testID={testID} className="my-1 flex-row items-center gap-2">
    <Icon icon={icon} size={14} tone="secondary" />
    <Text className="shrink text-footnote text-muted-foreground">{text}</Text>
  </View>
);

const useErrorClock = (data: AgentErrorData) => {
  const [nowMs, setNowMs] = useRowOwnedState(Date.now());

  useEffect(() => {
    const tick = nextClockTick(data, nowMs);

    if (Option.isNone(tick)) return;

    const timer = setTimeout(() => setNowMs(Date.now()), tick.value);

    return () => clearTimeout(timer);
  }, [data, nowMs, setNowMs]);

  return nowMs;
};

const leadIcon = (retrying: boolean, scheduled: boolean) => {
  if (retrying) return <AgentSpinner />;
  return scheduled ? (
    <Icon icon={Clock} size={16} tone="secondary" />
  ) : (
    <Icon icon={TriangleAlert} size={16} tone="destructive" />
  );
};

export const AgentErrorCard = ({
  data,
  className,
  accountReady = false,
  onRetry,
  onResumeWhenAvailable,
}: AgentErrorCardProps) => {
  const nowMs = useErrorClock(data);
  const retrying = data.phase === "retrying";
  const scheduled = resumeScheduled(data, nowMs);
  const quiet = retrying || scheduled;
  const resumesAt =
    scheduled && data.nextAttemptAt !== undefined
      ? formatResumeAt(data.nextAttemptAt, nowMs)
      : undefined;
  const status = resumesAt ?? agentErrorStatusLine(data, Math.floor(nowMs / 1000));

  if (data.phase === undefined || data.title === undefined) return null;
  if (isAgentNote(data))
    return (
      <QuietLine
        testID="agentNote"
        icon={data.kind === "draft-published" ? GitPullRequestDraft : ArrowLeftRight}
        text={data.title}
      />
    );
  if (data.phase === "recovered")
    return (
      <QuietLine
        testID="agentErrorRecovered"
        icon={CircleCheck}
        text={m.agents_activity_error_recovered({ title: data.title })}
      />
    );
  return (
    <View
      testID="agentErrorCard"
      accessibilityRole={quiet ? "summary" : "alert"}
      className={cn(
        "my-2 gap-1.5 rounded-2xl border p-4",
        quiet ? "border-border bg-muted/40" : "border-destructive/40 bg-destructive/5",
        className,
      )}
      style={{ borderCurve: "continuous" }}
    >
      <View className="flex-row items-start gap-3">
        <View className="h-[21px] justify-center">{leadIcon(retrying, scheduled)}</View>
        <View className="min-w-0 flex-1 gap-1.5">
          <Text className="font-medium text-[16px] text-foreground leading-[21px]">
            {withoutOrphan(data.title)}
          </Text>
          {data.detail ? (
            <Text className="text-[15px] text-muted-foreground leading-[21px]">
              {withoutOrphan(data.detail)}
            </Text>
          ) : null}
          {status ? (
            <Text className="text-footnote text-muted-foreground tabular-nums">{status}</Text>
          ) : null}
        </View>
      </View>
      <AgentErrorCardActions
        actions={errorActions(data, { nowMs, accountReady })}
        onRetry={onRetry}
        onResumeWhenAvailable={onResumeWhenAvailable}
      />
    </View>
  );
};
