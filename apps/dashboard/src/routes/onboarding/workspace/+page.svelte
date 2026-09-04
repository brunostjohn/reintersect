<script lang="ts">
  import { OnboardingShell, OrganisationForm, useOnboardingFlow } from "$lib/components/onboarding";

  const flow = useOnboardingFlow();
</script>

<OnboardingShell
  title="Name your workspace"
  description="Everyone you invite joins this workspace. You can change the name and logo later in Settings."
>
  <OrganisationForm hideHeader onCreated={() => flow.continue()} />
</OnboardingShell>
