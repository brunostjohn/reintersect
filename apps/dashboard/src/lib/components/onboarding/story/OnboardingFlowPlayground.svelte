<script lang="ts">
  import type { OnboardingFlow, OnboardingStepSlug } from "$lib/components/onboarding/steps";
  import type { FlowSpeed } from "$lib/story/fakeBackend";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import { FlowWorld } from "$lib/story/fakeBackend";
  import FlowPlaythroughPanel from "$lib/story/flows/FlowPlaythroughPanel.svelte";
  import FlowStoryProviders from "$lib/story/flows/FlowStoryProviders.svelte";
  import {
    FakeOnboardingFlow,
    provideFakeOnboardingFlow,
  } from "$lib/story/flows/fakeOnboardingFlow.svelte";
  import OnboardingStepPlayground from "./OnboardingStepPlayground.svelte";
  import {
    flowSteps,
    ONBOARDING_SCREENS,
    type OnboardingScenario,
    type OnboardingScreen,
    prepareWorld,
    scenarioWorld,
    screenLabel,
    screenStep,
  } from "./storyOnboarding";

  interface Props {
    scenario?: OnboardingScenario;
    speed?: FlowSpeed;
  }

  const { scenario = "founder", speed = "realistic" }: Props = $props();

  const JOINER_ONLY: ReadonlyArray<OnboardingScreen> = ["plan", "tools"];
  const BEFORE_SLACK: ReadonlyArray<OnboardingScreen> = [
    "you",
    "workspace",
    "domain",
    "import",
    "slack",
    "join-offer",
  ];
  const WIZARD_PATH = "/onboarding/slack";

  const storyScenario = untrack(() => scenario);
  const world = new FlowWorld(
    scenarioWorld(
      storyScenario,
      untrack(() => speed),
    ),
  );

  let flowKind = $state<OnboardingFlow>("owner");
  let extraScreen = $state<"join-offer" | "done" | "slack" | null>(null);
  let jumpKey = $state(0);

  const flow = new FakeOnboardingFlow({
    slug: "you",
    steps: () => flowSteps(world, flowKind),
    flow: () => flowKind,
    hasMember: () => world.onboarding.memberId.length > 0,
    onFinish: () => {
      extraScreen = "done";
    },
  });

  provideFakeOnboardingFlow(flow);

  const screen = $derived<OnboardingScreen>(extraScreen ?? flow.slug);
  const stage = $derived(
    extraScreen === null
      ? `Step ${flow.index + 1} of ${flow.steps.length} · ${screenLabel(storyScenario, screen)}` // i18n-ignore: storybook playground
      : screenLabel(storyScenario, screen),
  );

  const showStep = (slug: OnboardingStepSlug) => {
    extraScreen = null;
    flow.goTo(slug);
  };

  watch(
    () => flow.slug,
    (slug) => {
      if (extraScreen === "slack" && slug !== "import") extraScreen = null;
    },
  );

  const openWizard = (path: string) => {
    if (!path.startsWith(WIZARD_PATH)) return false;

    extraScreen = "slack";
    return true;
  };

  watch(
    () => world.onboarding.signal,
    (signal) => {
      if (signal === null) return;
      if (signal.kind === "joinedByDomain") {
        flowKind = "joiner";
        showStep("plan");
        return;
      }
      if (signal.kind === "offerDismissed") {
        showStep("workspace");
        return;
      }
      if (screen !== "you") return;
      if (world.onboarding.offer) {
        extraScreen = "join-offer";
        return;
      }

      showStep(world.onboarding.org === null ? "workspace" : "domain");
    },
  );

  const jumpTo = (value: string) => {
    const target = value as OnboardingScreen;

    prepareWorld({ world, scenario: storyScenario, screen: target });
    if (BEFORE_SLACK.includes(target)) world.jumpTo("connect");

    flowKind = storyScenario === "joiner" && JOINER_ONLY.includes(target) ? "joiner" : "owner";
    extraScreen =
      target === "join-offer" || target === "done" || target === "slack" ? target : null;
    if (target !== "join-offer" && target !== "done") flow.goTo(screenStep(target));
    jumpKey += 1;
  };
</script>

<FlowStoryProviders {world} onNavigate={openWizard}>
  <div class="min-h-svh overflow-y-auto bg-background text-foreground">
    {#key `${screen}:${jumpKey}`}
      <OnboardingStepPlayground {world} {screen} />
    {/key}
  </div>

  <FlowPlaythroughPanel
    {stage}
    screens={ONBOARDING_SCREENS[storyScenario]}
    current={screen}
    speed={world.pace.speed}
    onJump={jumpTo}
    onSpeed={(next) => (world.pace.speed = next)}
    onReset={() => jumpTo("you")}
  />
</FlowStoryProviders>
