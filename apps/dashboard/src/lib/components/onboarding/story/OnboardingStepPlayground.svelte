<script lang="ts">
  import type { FlowWorld } from "$lib/story/fakeBackend";
  import type { OnboardingScreen } from "./storyOnboarding";
  import { m } from "@reintersect/copy/messages";
  import ImportSourceStep from "$lib/components/chatImport/picker/ImportSourceStep.svelte";
  import SlackWizardPlayground from "$lib/components/chatImport/story/SlackWizardPlayground.svelte";
  import DomainStep from "$lib/components/onboarding/DomainStep.svelte";
  import JoinOfferCard from "$lib/components/onboarding/JoinOfferCard.svelte";
  import OnboardingShell from "$lib/components/onboarding/OnboardingShell.svelte";
  import OrganisationForm from "$lib/components/onboarding/OrganisationForm.svelte";
  import PlanStep from "$lib/components/onboarding/PlanStep.svelte";
  import { CHAT_IMPORT_PROVIDERS } from "$lib/components/onboarding/steps";
  import TeamStep from "$lib/components/onboarding/TeamStep.svelte";
  import ToolsStep from "$lib/components/onboarding/tools/ToolsStep.svelte";
  import { useOnboardingFlow } from "$lib/components/onboarding/useOnboardingFlow.svelte";
  import YouForm from "$lib/components/onboarding/YouForm.svelte";
  import OnboardingDonePlayground from "./OnboardingDonePlayground.svelte";

  interface Props {
    world: FlowWorld;
    screen: OnboardingScreen;
    connectInvite?: boolean;
  }

  const { world, screen, connectInvite = false }: Props = $props();

  const flow = useOnboardingFlow();
</script>

{#if screen === "you"}
  <OnboardingShell
    title={m.onboarding_you_title()}
    description={m.onboarding_you_description()}
    finalStep={connectInvite ? "workspace" : undefined}
    finalNextLabel={connectInvite ? m.onboarding_step_label_connected_circle() : undefined}
  >
    <YouForm class="w-full bg-background" />
  </OnboardingShell>
{:else if screen === "workspace"}
  <OnboardingShell
    title={m.onboarding_workspace_title()}
    description={m.onboarding_workspace_description()}
    finalNextLabel={connectInvite ? m.onboarding_step_label_connected_circle() : undefined}
  >
    <OrganisationForm hideHeader onCreated={() => flow.continue()} />
  </OnboardingShell>
{:else if screen === "import"}
  <ImportSourceStep providers={CHAT_IMPORT_PROVIDERS} />
{:else if screen === "slack"}
  <SlackWizardPlayground {world} />
{:else if screen === "domain"}
  <DomainStep />
{:else if screen === "team"}
  <TeamStep />
{:else if screen === "tools"}
  <ToolsStep />
{:else if screen === "plan"}
  <PlanStep />
{:else if screen === "join-offer"}
  {#if world.onboarding.offer}
    <JoinOfferCard offer={world.onboarding.offer} email={world.onboarding.user.email} />
  {/if}
{:else}
  <OnboardingDonePlayground {world} />
{/if}
