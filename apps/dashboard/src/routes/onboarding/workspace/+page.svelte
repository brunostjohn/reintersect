<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { OnboardingShell, OrganisationForm, useOnboardingFlow } from "$lib/components/onboarding";

  const flow = useOnboardingFlow();
</script>

<OnboardingShell
  title={m.onboarding_workspace_title()}
  description={m.onboarding_workspace_description()}
>
  <OrganisationForm hideHeader onCreated={() => flow.continue()} />
</OnboardingShell>
