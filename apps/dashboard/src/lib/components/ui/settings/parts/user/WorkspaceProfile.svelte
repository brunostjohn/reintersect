<script lang="ts">
  import { queries } from "@reintersect/zero";
  import {
    HiddenJoinOfferNotice,
    WorkspaceDomainSettings,
  } from "$lib/components/ui/settings/parts/organisation/domain";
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

<WorkspaceDomainSettings />

<HiddenJoinOfferNotice />
