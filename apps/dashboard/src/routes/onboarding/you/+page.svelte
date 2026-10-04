<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { pendingConnectInvite } from "$lib/components/auth/connectInvite";
  import { OnboardingShell, YouForm } from "$lib/components/onboarding";

  const joiningConnection = Option.isSome(pendingConnectInvite());
</script>

<OnboardingShell
  title={m.onboarding_you_title()}
  description={m.onboarding_you_description()}
  finalStep={joiningConnection ? "workspace" : undefined}
  finalNextLabel={joiningConnection ? m.onboarding_step_label_connected_circle() : undefined}
>
  <YouForm class="w-full bg-background" />
</OnboardingShell>
