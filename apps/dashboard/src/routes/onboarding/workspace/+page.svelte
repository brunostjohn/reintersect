<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { completeOnboardingFlow } from "$lib/analytics/onboardingFlow";
  import { pendingConnectInvite } from "$lib/components/auth/connectInvite";
  import { OnboardingShell, OrganisationForm, useOnboardingFlow } from "$lib/components/onboarding";

  const flow = useOnboardingFlow();
  const connectInvite = Option.getOrUndefined(pendingConnectInvite());

  const finishConnected = async () => {
    analytics.capture("onboarding_step_completed", {
      step: "workspace",
      flow: flow.flow,
      step_index: flow.index,
    });
    analytics.capture("onboarding_completed", {
      flow: flow.flow,
      skipped_steps: 0,
      total_steps: flow.index + 1,
    });

    await goto(resolve("/(app)/connected"), { replaceState: true });
    completeOnboardingFlow();
  };

  const created = () => (connectInvite ? finishConnected() : flow.continue());
</script>

<OnboardingShell
  title={m.onboarding_workspace_title()}
  description={m.onboarding_workspace_description()}
  finalNextLabel={connectInvite ? m.onboarding_step_label_connected_circle() : undefined}
>
  <OrganisationForm hideHeader {connectInvite} onCreated={created} />
</OnboardingShell>
