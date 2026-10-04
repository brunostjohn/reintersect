<script lang="ts">
  import type { OnboardingStepSlug } from "$lib/components/onboarding/steps";
  import { untrack } from "svelte";
  import { FlowWorld } from "$lib/story/fakeBackend";
  import FlowStoryProviders from "$lib/story/flows/FlowStoryProviders.svelte";
  import {
    FakeOnboardingFlow,
    provideFakeOnboardingFlow,
  } from "$lib/story/flows/fakeOnboardingFlow.svelte";
  import OnboardingStepPlayground from "./OnboardingStepPlayground.svelte";
  import {
    flowSteps,
    type OnboardingScenario,
    type OnboardingScreen,
    prepareWorld,
    scenarioWorld,
  } from "./storyOnboarding";

  interface Props {
    scenario: OnboardingScenario;
    screen: OnboardingScreen;
    label: string;
    connectInvite?: boolean;
  }

  const { scenario, screen, label, connectInvite = false }: Props = $props();

  const frame = untrack(() => ({ scenario, screen }));
  const world = new FlowWorld(scenarioWorld(frame.scenario));
  const flowKind = frame.scenario === "joiner" && frame.screen !== "you" ? "joiner" : "owner";
  const stepSlug = (
    frame.screen === "join-offer" || frame.screen === "done" ? "you" : frame.screen
  ) as OnboardingStepSlug;

  prepareWorld({ world, scenario: frame.scenario, screen: frame.screen });
  provideFakeOnboardingFlow(
    new FakeOnboardingFlow({
      slug: stepSlug,
      steps: () => flowSteps(world, flowKind),
      flow: () => flowKind,
      hasMember: () => world.onboarding.memberId.length > 0,
      onFinish: () => undefined,
    }),
  );
</script>

<figure class="flex flex-col gap-2">
  <figcaption class="text-xs font-medium text-muted-foreground">{label}</figcaption>
  <div
    class="relative h-[44rem] w-[34rem] max-w-full overflow-hidden rounded-xl border border-border/70 bg-background [transform:translateZ(0)]"
  >
    <div class="h-full overflow-y-auto">
      <FlowStoryProviders {world} toaster={false}>
        <OnboardingStepPlayground {world} screen={frame.screen} {connectInvite} />
      </FlowStoryProviders>
    </div>
  </div>
</figure>
