<script lang="ts">
  import { Separator } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { useSession } from "$lib/hooks";
  import ProfileForm from "./ProfileForm.svelte";

  const session = useSession();
  const { user } = $derived(session);
</script>

<div class="space-y-6 p-4">
  <div>
    <h3 class="text-lg font-medium">Profile</h3>
    <p class="text-sm text-muted-foreground">This is how others will see you on the site.</p>
  </div>
  <Separator />
  {#if !user}
    <div class="flex flex-col items-center gap-1 text-muted-foreground">
      <LoaderCircle class="animate-spin" />
      <p>Fetching your profile...</p>
    </div>
  {:else}
    <ProfileForm />
  {/if}
  <!-- <ProfileForm data={data.form} /> -->
</div>
