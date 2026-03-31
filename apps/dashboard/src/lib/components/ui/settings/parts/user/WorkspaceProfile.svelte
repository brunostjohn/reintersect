<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import WorkspaceProfileForm from "$lib/components/ui/settings/parts/user/WorkspaceProfileForm.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
</script>

<SettingPartContainer
  title="Workspace Profile"
  description="This is how others will see you in this Workspace."
>
  {#if meMemberQuery.current}
    <WorkspaceProfileForm query={meMemberQuery.current} />
  {/if}
</SettingPartContainer>
