<script lang="ts">
  import SettingPartContainer from "../../SettingPartContainer.svelte";
  import WorkspaceForm from "./WorkspaceForm.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { thisOrg } from "@reintersect/backend/zeroSchema";

  const thisOrgQuery = useZeroQuery((auth) =>
    thisOrg(auth, { memberId: auth.memberId, orgId: auth.orgId })
  );
</script>

<SettingPartContainer title="Workspace" description="Manage your workspace details.">
  {#if !thisOrgQuery.isFetching && thisOrgQuery.current}
    <WorkspaceForm thisOrg={thisOrgQuery.current} />
  {/if}
</SettingPartContainer>
