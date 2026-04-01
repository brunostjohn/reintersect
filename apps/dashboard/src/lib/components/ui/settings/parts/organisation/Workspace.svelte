<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import WorkspaceForm from "$lib/components/ui/settings/parts/organisation/WorkspaceForm.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const thisOrgQuery = useZeroQuery(() => queries.orgs.thisOrg());
</script>

<SettingPartContainer title="Workspace" description="Manage your workspace details.">
  {#if thisOrgQuery.current}
    <WorkspaceForm thisOrg={thisOrgQuery.current} />
  {/if}
</SettingPartContainer>
