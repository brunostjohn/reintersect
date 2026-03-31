<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import ProfileForm from "$lib/components/ui/settings/parts/user/ProfileForm.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
</script>

<SettingPartContainer title="Profile" description="This is how others will see you in Reintersect.">
  {#if meMemberQuery.current}
    <ProfileForm query={meMemberQuery.current} />
  {/if}
</SettingPartContainer>
