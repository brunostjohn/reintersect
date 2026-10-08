import type { OnboardingStepSlug } from "@/components/onboarding/steps";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { onboardingStepLabel } from "@/components/onboarding/steps";

export interface OnboardingProgressProps {
  steps: readonly OnboardingStepSlug[];
  current: OnboardingStepSlug;
}

const TABULAR = { fontVariant: ["tabular-nums" as const] };

export const OnboardingProgress = ({ steps, current }: OnboardingProgressProps) => {
  const index = Math.max(steps.indexOf(current), 0);
  const position = index + 1;
  const total = steps.length;
  const upcoming = steps[index + 1];

  return (
    <View
      className="gap-2"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={m.common_a11y_setup_progress()}
      accessibilityValue={{ max: total, min: 0, now: position }}
    >
      <View className="flex-row gap-1">
        {steps.map((slug, stepIndex) => (
          <View
            key={slug}
            className={cn(
              "h-1 flex-1 rounded-full",
              stepIndex <= index ? "bg-foreground" : "bg-foreground/15 dark:bg-foreground/30",
            )}
          />
        ))}
      </View>
      <View className="flex-row items-baseline justify-between gap-3">
        <Text className="text-muted-foreground text-xs" style={TABULAR}>
          {m.onboarding_progress_position({ position, total })}
        </Text>
        <Text numberOfLines={1} className="shrink text-muted-foreground text-xs">
          {upcoming === undefined
            ? m.onboarding_progress_last_step()
            : m.onboarding_progress_next({ label: onboardingStepLabel(upcoming) })}
        </Text>
      </View>
    </View>
  );
};
