<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import LogoOnly from "$lib/components/LogoOnly.svelte";
  import OnboardingInviteMemberForm from "$lib/components/ui/settings/parts/organisation/membersTable/OnboardingInviteMemberForm.svelte";
  import { useTitle } from "$lib/hooks";

  const continueToApp = async () => {
    await goto(resolve("/"));
  };

  const goToInvitesSettings = async () => {
    await goto(resolve("/settings/workspace/invites"));
  };

  useTitle((titleStore) => {
    titleStore.title = "Invite your team | Reintersect";
  });
</script>

<div class="flex h-full w-full flex-row justify-center gap-4">
  <div class="mx-auto my-auto w-full max-w-sm pb-24">
    <div class="flex flex-col">
      <div class="mb-8 flex flex-col items-center gap-2">
        <div class="flex items-center justify-center rounded-md">
          <LogoOnly class="h-10 w-fit" />
        </div>
        <span class="sr-only">Reintersect</span>
        <h1 class="text-xl font-bold">Bring your team in</h1>
        <div class="text-center text-sm text-muted-foreground">
          Reintersect works best when the people you collaborate with are already here.
        </div>
      </div>

      <OnboardingInviteMemberForm onDone={continueToApp} onFailure={goToInvitesSettings} />

      <Button
        variant="ghost"
        class="mt-2 w-full text-muted-foreground"
        onclick={() => void continueToApp()}
      >
        Skip for now
      </Button>
    </div>
  </div>
</div>
