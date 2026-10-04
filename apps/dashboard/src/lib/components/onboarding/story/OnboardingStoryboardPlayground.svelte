<script lang="ts">
  import type { OnboardingScenario, OnboardingScreen } from "./storyOnboarding";
  import OnboardingStoryboardFramePlayground from "./OnboardingStoryboardFramePlayground.svelte";

  interface Frame {
    readonly scenario: OnboardingScenario;
    readonly screen: OnboardingScreen;
    readonly label: string;
    readonly connectInvite?: boolean;
  }

  const FRAMES: ReadonlyArray<Frame> = [
    { scenario: "founder", screen: "you", label: "1. You" },
    { scenario: "founder", screen: "workspace", label: "2. Workspace" },
    { scenario: "founder", screen: "you", label: "Connect invite: you", connectInvite: true },
    {
      scenario: "founder",
      screen: "workspace",
      label: "Connect invite: workspace",
      connectInvite: true,
    },
    { scenario: "founder", screen: "domain", label: "3. Domain" },
    { scenario: "founder", screen: "import", label: "4. Import" },
    { scenario: "founder", screen: "slack", label: "4. Import: Slack" },
    { scenario: "founder", screen: "team", label: "5. People" },
    { scenario: "founder", screen: "plan", label: "6. Plan" },
    { scenario: "founder", screen: "tools", label: "7. Tools" },
    { scenario: "founder", screen: "done", label: "8. You're in" },
    { scenario: "joiner", screen: "join-offer", label: "Joiner: join offer" },
  ];
</script>

<div class="flex flex-wrap gap-6 bg-muted/20 p-6 text-foreground">
  {#each FRAMES as frame (frame.label)}
    <OnboardingStoryboardFramePlayground
      scenario={frame.scenario}
      screen={frame.screen}
      label={frame.label}
      connectInvite={frame.connectInvite}
    />
  {/each}
</div>
