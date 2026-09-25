<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { OnboardingShell, YouForm } from "$lib/components/onboarding";
</script>

<OnboardingShell title={m.onboarding_you_title()} description={m.onboarding_you_description()}>
  <YouForm class="w-full bg-background" />
</OnboardingShell>
