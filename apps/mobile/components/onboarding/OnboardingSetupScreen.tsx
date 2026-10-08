import type { SetupItemSlug } from "@reintersect/zero";
import type { ComponentType } from "react";
import type { OnboardingFlow, SetupStepSlug } from "@/components/onboarding/steps";
import type { SetupStepProps } from "@/components/onboarding/types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Array, Option } from "effect";
import { Stack, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { DomainStep } from "@/components/onboarding/DomainStep";
import { ImportStep } from "@/components/onboarding/ImportStep";
import {
  captureOnboardingCompleted,
  captureOnboardingStep,
} from "@/components/onboarding/onboardingAnalytics";
import { PlanStep } from "@/components/onboarding/PlanStep";
import { isSetupStep, resolveOnboardingFlow } from "@/components/onboarding/steps";
import { TeamStep } from "@/components/onboarding/TeamStep";
import { ToolsStep } from "@/components/onboarding/ToolsStep";
import { useOnboardingSteps } from "@/components/onboarding/useOnboardingSteps";
import { useMe } from "@/hooks/useMe";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { runMutation } from "@/lib/runMutation";

const STEP_SCREENS: Record<SetupStepSlug, ComponentType<SetupStepProps>> = {
  domain: DomainStep,
  import: ImportStep,
  plan: PlanStep,
  team: TeamStep,
  tools: ToolsStep,
};

const checklistSlugsSkippedBy = (step: SetupStepSlug, flow: OnboardingFlow) => {
  const skipped: Record<SetupStepSlug, readonly SetupItemSlug[]> = {
    domain: ["domain"],
    plan: [],
    import: [],
    team: ["invite"],
    tools: flow === "owner" ? ["integrations", "connectors"] : ["connectors"],
  };
  return skipped[step];
};

export const OnboardingSetupScreen = () => {
  const { me } = useMe();

  if (!me) return <Stack.Screen options={{ title: "" }} />;

  return <SetupFlow flow={resolveOnboardingFlow(me.role)} />;
};

const SetupFlow = ({ flow }: { flow: OnboardingFlow }) => {
  const router = useRouter();
  const z = useZero();
  const steps = useOnboardingSteps(flow);
  const setupSteps = Array.filter(steps, isSetupStep);
  const [chosen, setChosen] = useState<SetupStepSlug | null>(null);
  const [skippedCount, setSkippedCount] = useState(0);
  const current =
    chosen !== null && setupSteps.includes(chosen) ? chosen : (setupSteps[0] ?? "tools");
  const index = setupSteps.indexOf(current);
  const previous = Array.get(setupSteps, index - 1);

  const viewedStep = useRef<SetupStepSlug | null>(null);

  useEffect(() => {
    if (viewedStep.current === current) return;
    viewedStep.current = current;
    captureOnboardingStep({ flow, event: "onboarding_step_viewed", step: current, steps });
  }, [current, flow, steps]);

  const close = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/");
  };

  const advance = (skipped: boolean) => {
    captureOnboardingStep({
      flow,
      event: skipped ? "onboarding_step_skipped" : "onboarding_step_completed",
      step: current,
      steps,
    });
    if (skipped) {
      for (const slug of checklistSlugsSkippedBy(current, flow)) {
        runMutation(z.mutate(mutators.member.skipSetupItem({ slug })), { silent: true });
      }
    }
    const skippedTotal = skippedCount + (skipped ? 1 : 0);
    setSkippedCount(skippedTotal);
    Option.match(Array.get(setupSteps, index + 1), {
      onNone: () => {
        captureOnboardingCompleted({ flow, skippedSteps: skippedTotal, totalSteps: steps.length });
        close();
      },
      onSome: setChosen,
    });
  };

  const back = () => {
    if (Option.isSome(previous)) setChosen(previous.value);
  };

  const finishLater = () => {
    captureOnboardingStep({ flow, event: "onboarding_finish_later_clicked", step: current, steps });
    close();
  };

  const StepScreen = STEP_SCREENS[current];

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false, headerBackVisible: false, title: "" }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon={NATIVE_ICONS["arrow-left"]}
          iconRenderingMode="template"
          accessibilityLabel={m.common_actions_back()}
          hidden={Option.isNone(previous)}
          onPress={back}
        />
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button onPress={finishLater}>
          {m.onboarding_shell_finish_later()}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <StepScreen
        key={current}
        steps={steps}
        flow={flow}
        onContinue={() => advance(false)}
        onSkip={() => advance(true)}
      />
    </>
  );
};
