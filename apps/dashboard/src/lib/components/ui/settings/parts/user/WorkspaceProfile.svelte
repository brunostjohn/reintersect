<script lang="ts">
  import { m } from "@reintersect/copy/messages";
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
  title={m.settings_user_nav_workspace_profile()}
  description={m.settings_user_workspace_profile_description()}
>
  {#if meMemberQuery.current}
    <WorkspaceProfileForm query={meMemberQuery.current} />
  {/if}
</SettingPartContainer>

<WorkspaceDomainSettings />

<HiddenJoinOfferNotice />
