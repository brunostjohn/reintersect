<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useSetupSkip } from "$lib/components/setup";
  import OnboardingInviteMemberForm from "$lib/components/ui/settings/parts/organisation/membersTable/OnboardingInviteMemberForm.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import OnboardingShell from "./OnboardingShell.svelte";
  import StepActions from "./StepActions.svelte";
  import { useOnboardingFlow } from "./useOnboardingFlow.svelte";

  const flow = useOnboardingFlow();
  const orgQuery = useZeroQuery(() => queries.orgs.current());
  const setupSkip = useSetupSkip();

  const claimedDomain = $derived(orgQuery.current?.emailDomain ?? "");
  const autoJoin = $derived(orgQuery.current?.letUsersJoinByDomain === true);
  const title = $derived(
    claimedDomain && autoJoin
      ? m.onboarding_team_title_auto_join()
      : m.common_labels_invite_people(),
  );
  const description = $derived(
    claimedDomain && autoJoin
      ? m.onboarding_team_description_auto_join({ domain: claimedDomain })
      : m.onboarding_team_description(),
  );

  const goToInvitesSettings = async () => {
    await goto(resolve("/settings/workspace/invites"));
  };

  const skip = () => {
    setupSkip.skip(["invite"]);
    void flow.skip();
  };
</script>

<OnboardingShell {title} {description}>
  <OnboardingInviteMemberForm onDone={() => flow.continue()} onFailure={goToInvitesSettings} />

  <StepActions showPrimary={false} skippable onSkip={skip} />
</OnboardingShell>
