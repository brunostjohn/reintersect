<script lang="ts">
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { useSession } from "$lib/hooks";
  import ProfileForm from "./ProfileForm.svelte";
  import SettingPartContainer from "../../SettingPartContainer.svelte";

  const session = useSession();
  const { user } = $derived(session);
</script>

<SettingPartContainer title="Profile" description="This is how others will see you in Reintersect.">
  {#if !user}
    <div class="flex flex-col items-center gap-1 text-muted-foreground">
      <LoaderCircle class="animate-spin" />
      <p>Fetching your profile...</p>
    </div>
  {:else}
    <ProfileForm />
  {/if}
</SettingPartContainer>
