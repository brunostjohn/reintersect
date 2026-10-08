import type { Post } from "@/components/posts/postContext";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronDown, CircleAlert, CircleDashed } from "lucide-react-native";
import { Fragment, useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useTimestamp } from "@/hooks/useTimestamp";
import { haptics } from "@/lib/haptics";
import { memberDisplayName } from "@/lib/people";

type DecisionRun = NonNullable<Post["latestDecisionRun"]>;
type StageState = "complete" | "active" | "next";

const FLIPPED = { transform: [{ rotate: "180deg" }] };

const STAGES = [
  { id: "gathering", label: m.circles_decision_stage_gathering },
  { id: "extracting", label: m.circles_decision_stage_extracting },
  { id: "composing", label: m.circles_decision_stage_composing },
] as const;

const activeStageIndex = (status: string) => {
  if (status === "extracting") return 1;
  if (status === "composing" || status === "publishing") return 2;
  return 0;
};

const stageState = (index: number, active: number): StageState => {
  if (index < active) return "complete";
  if (index === active) return "active";
  return "next";
};

const DOT_CLASS: Record<StageState, string> = {
  complete: "bg-muted-foreground/70",
  active: "bg-brand-500",
  next: "border border-muted-foreground/35",
};

const LABEL_CLASS: Record<StageState, string> = {
  complete: "text-muted-foreground",
  active: "font-medium text-foreground",
  next: "text-muted-foreground/60",
};

const requesterName = (run: DecisionRun) =>
  run.requestedByMemberId === null
    ? m.circles_member_fallback()
    : memberDisplayName(run.requestedByMember?.user);

export const DecisionRunStages = ({ status }: { status: string }) => {
  const active = activeStageIndex(status);

  return (
    <View
      testID="decisionRunStages"
      accessibilityRole="progressbar"
      accessibilityLabel={STAGES[active]?.label()}
      className="mt-3 ml-1"
    >
      {STAGES.map((stage, index) => {
        const state = stageState(index, active);
        return (
          <Fragment key={stage.id}>
            <View className="flex-row items-center gap-2.5">
              <View className={cn("size-2 rounded-full", DOT_CLASS[state])} />
              <Text className={cn("text-[13px] leading-5", LABEL_CLASS[state])}>
                {stage.label()}
              </Text>
            </View>
            {index < STAGES.length - 1 ? (
              <View
                className={cn(
                  "ml-[3.5px] h-3 w-px",
                  index < active ? "bg-muted-foreground/45" : "bg-border",
                )}
              />
            ) : null}
          </Fragment>
        );
      })}
    </View>
  );
};

export interface DecisionRunStatusProps {
  run: DecisionRun;
  docked: boolean;
  onCancel?: () => void;
}

export const DecisionRunStatus = ({ run, docked, onCancel }: DecisionRunStatusProps) => {
  const [open, setOpen] = useState(false);
  const time = useTimestamp(run.createdAt);
  const label = docked ? m.circles_decision_updating() : m.circles_decision_resolving();
  const step = STAGES[activeStageIndex(run.status)]?.label().toLocaleLowerCase() ?? "";

  return (
    <View
      testID={docked ? "decisionUpdating" : "decisionPending"}
      accessibilityLiveRegion="polite"
      className="px-4 py-3"
    >
      <View className="flex-row items-center gap-2">
        <Pressable
          testID="decisionRunToggle"
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${label}, ${step}`}
          onPress={() => {
            haptics.select();
            setOpen(!open);
          }}
          hitSlop={{ bottom: 12, top: 12 }}
          className="min-w-0 flex-1 flex-row items-center active:opacity-60"
        >
          {open ? null : (
            <View className="mr-1.5 w-3.5 items-center">
              <View className="size-2 rounded-full bg-brand-500" />
            </View>
          )}
          <Text className="mr-2 shrink-0 font-medium text-[13px] text-muted-foreground">
            {label}
          </Text>
          <Text numberOfLines={1} className="min-w-0 shrink text-[13px] text-muted-foreground">
            {step}
          </Text>
          <View className="ml-1" style={open ? FLIPPED : undefined}>
            <Icon icon={ChevronDown} size={14} tone="secondary" />
          </View>
        </Pressable>
        {onCancel ? (
          <Pressable
            testID="decisionCancelButton"
            accessibilityRole="button"
            onPress={() => {
              haptics.tap();
              onCancel();
            }}
            hitSlop={{ bottom: 8, left: 4, right: 4, top: 8 }}
            className="-my-1 h-7 justify-center rounded-md px-2.5 active:bg-muted"
          >
            <Text className="font-medium text-muted-foreground text-xs">
              {m.common_actions_cancel()}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {open ? <DecisionRunStages status={run.status} /> : null}
      <Text className="mt-2 text-muted-foreground text-xs leading-5 tabular-nums">
        {`${m.circles_decision_started_by()} `}
        <Text className="font-medium text-foreground/80 text-xs">{requesterName(run)}</Text>
        {` ${time}.`}
      </Text>
    </View>
  );
};

export interface DecisionRunFailureProps {
  run: DecisionRun;
  docked: boolean;
  insufficient: boolean;
  onRetry?: () => void;
}

const failureTitle = ({ docked, insufficient }: Omit<DecisionRunFailureProps, "run">) => {
  if (docked) return m.circles_decision_update_failed();
  if (insufficient) return m.circles_decision_insufficient();
  return m.circles_decision_failed();
};

export const DecisionRunFailure = ({
  run,
  docked,
  insufficient,
  onRetry,
}: DecisionRunFailureProps) => (
  <View testID="decisionFailed" accessibilityLiveRegion="polite" className="px-4 py-3">
    <View className="flex-row items-center gap-2.5">
      <Icon icon={insufficient ? CircleDashed : CircleAlert} size={14} tone="secondary" />
      <Text className="min-w-0 flex-1 font-medium text-[13px] text-foreground">
        {failureTitle({ docked, insufficient })}
      </Text>
      {onRetry ? (
        <Pressable
          testID="decisionRetryButton"
          accessibilityRole="button"
          onPress={() => {
            haptics.tap();
            onRetry();
          }}
          hitSlop={{ bottom: 8, left: 4, right: 4, top: 8 }}
          className="-my-1 h-7 justify-center rounded-md bg-muted px-2.5 active:opacity-70"
        >
          <Text className="font-medium text-foreground text-xs">
            {m.common_actions_try_again()}
          </Text>
        </Pressable>
      ) : null}
    </View>
    <Text className="mt-1.5 ml-6 text-[13px] text-muted-foreground leading-5">
      {run.failureReason ?? m.circles_decision_insufficient_reason()}
    </Text>
  </View>
);
